import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, MoreHorizontal, Plus, Route, UserRound } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import type {
  Athlete,
  AthleteGroup,
  TrainingPlan,
  TrainingPlanApplyResponse,
  WorkoutTemplate,
  WorkoutTemplateFolder,
} from '../../api/planning-contracts';
import { cancelAssignmentBatch } from '../../api/coach';
import {
  createTrainingPlan,
  createTrainingPlanFromCalendar,
  deleteTrainingPlan,
  duplicateTrainingPlan,
  getTrainingPlans,
  updateTrainingPlan,
} from '../../api/training-plans';
import { toApiError } from '../../api/client';
import { getPlanningSession } from '../../planning-session';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import { GlassEmptyState, GlassLoadingState } from '../glass';
import { BoardToast, type BoardToastState } from '../coach-board/BoardToast';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { PlanningNotice } from './WorkoutStructureBar';
import { TrainingPlanBuilder } from './TrainingPlanBuilder';
import { TrainingPlanApplyDialog } from './TrainingPlanApplyDialog';
import { addDaysIso, todayIsoDate } from './assignment-board';
import { startOfWeek } from './schedule-weeks';
import { scheduleAthleteName } from './schedule-dialog-state';
import { AppSelect } from '../ui/app-select';
import {
  describePlanApplyDone,
  draftFromPlan,
  emptyPlanDraft,
  formatPlanKm,
  isDraftDirty,
  levelLabel,
  phaseLabel,
  planTotals,
  toSaveRequest,
  validatePlanDraft,
  type PlanDraft,
} from './training-plan-state';

// The "Plans" tab of the Library: plan cards, the builder, the apply sheet and "save weeks from an
// athlete's calendar". Plans reuse Library workouts by reference; the server schedules them through the
// same assignment path as a single workout, as one batch that Undo removes.

const INPUT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

type TrainingPlansSectionProps = {
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  athletes: ReadonlyArray<Athlete>;
  groups: ReadonlyArray<AthleteGroup>;
  /** The Library has no workouts yet: the empty state points to the Workouts tab. */
  onOpenWorkouts: () => void;
};

export function TrainingPlansSection({ templates, folders, athletes, groups, onOpenWorkouts }: TrainingPlansSectionProps) {
  const { clubId, coachEmail } = getPlanningSession();
  const [plans, setPlans] = useState<TrainingPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [savedDraft, setSavedDraft] = useState<PlanDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [builderError, setBuilderError] = useState('');
  const [applyPlan, setApplyPlan] = useState<TrainingPlan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TrainingPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [toast, setToast] = useState<BoardToastState | null>(null);
  const saveGateRef = useRef(createAsyncActionGate());
  const actionGateRef = useRef(createAsyncActionGate());
  const templatesById = useMemo(() => new Map(templates.map((template) => [template.templateId, template])), [templates]);

  const loadPlans = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await getTrainingPlans(clubId);
      setPlans(response.items);
    } catch (err) {
      setPlans([]);
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  const openBuilder = (next: PlanDraft) => {
    setDraft(next);
    setSavedDraft(next);
    setBuilderError('');
    setNotice('');
  };

  const dirty = draft && savedDraft ? isDraftDirty(draft, savedDraft) : false;

  const leaveBuilder = () => {
    setDraft(null);
    setSavedDraft(null);
    setDiscardOpen(false);
  };

  const requestBack = () => (dirty ? setDiscardOpen(true) : leaveBuilder());

  const savePlan = () => saveGateRef.current.run(async () => {
    if (!draft) return;
    const invalid = validatePlanDraft(draft);
    if (invalid) {
      setBuilderError(invalid);
      return;
    }
    try {
      setSaving(true);
      setBuilderError('');
      const request = toSaveRequest(draft, { clubId, coachEmail });
      const saved = draft.planId ? await updateTrainingPlan(draft.planId, request) : await createTrainingPlan(request);
      const next = draftFromPlan(saved);
      setDraft(next);
      setSavedDraft(next);
      setNotice(t('Plan saved.'));
      await loadPlans();
    } catch (err) {
      setBuilderError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  });

  const duplicate = (plan: TrainingPlan) => actionGateRef.current.run(async () => {
    try {
      setError('');
      setNotice('');
      const copy = await duplicateTrainingPlan(plan.planId, { clubId, coachEmail, name: t('{name} (copy)', { name: plan.name }) });
      await loadPlans();
      openBuilder(draftFromPlan(copy));
    } catch (err) {
      setError(toApiError(err).message);
    }
  });

  const confirmDelete = () => actionGateRef.current.run(async () => {
    if (!deleteTarget) return;
    try {
      setBusy(true);
      setError('');
      await deleteTrainingPlan(clubId, coachEmail, deleteTarget.planId);
      setDeleteTarget(null);
      setNotice(t('Plan deleted. Workouts already scheduled from it stay on the calendar.'));
      await loadPlans();
    } catch (err) {
      setDeleteTarget(null);
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  });

  const handleApplied = (plan: TrainingPlan, result: TrainingPlanApplyResponse) => {
    const batchId = result.assignmentBatchId;
    const id = Date.now();
    setToast({
      id,
      tone: 'success',
      message: `${describePlanApplyDone(result)} · ${plan.name}`,
      onUndo: batchId ? () => void undoApply(id, batchId, plan.name) : undefined,
    });
  };

  const undoApply = async (id: number, assignmentBatchId: string, planName: string) => {
    setToast((current) => (current ? { ...current, busy: true } : current));
    try {
      const response = await cancelAssignmentBatch({ clubId, coachEmail, assignmentBatchId });
      setToast({
        id: id + 1,
        tone: response.failedCount > 0 ? 'error' : 'success',
        message: response.failedCount > 0
          ? t('Some workouts could not be removed from Garmin. Check Scheduled workouts.')
          : tn(response.cancelledCount, '{count} workout of “{name}” removed.', '{count} workouts of “{name}” removed.', { name: planName }),
      });
    } catch (err) {
      setToast({ id: id + 1, tone: 'error', message: toApiError(err).message });
    }
  };

  // ---- Builder view ----
  if (draft) {
    const savedPlan = draft.planId ? plans.find((plan) => plan.planId === draft.planId) ?? null : null;
    return (
      <>
        {notice ? <PlanningNotice tone="success">{notice}</PlanningNotice> : null}
        <TrainingPlanBuilder
          draft={draft}
          onChange={setDraft}
          templates={templates}
          folders={folders}
          saving={saving}
          error={builderError}
          dirty={dirty}
          onSave={() => void savePlan()}
          onBack={requestBack}
          onApply={() => setApplyPlan(savedPlan)}
        />
        <TrainingPlanApplyDialog
          open={applyPlan !== null}
          onOpenChange={(open) => (!open ? setApplyPlan(null) : null)}
          plan={applyPlan}
          athletes={athletes}
          groups={groups}
          onApplied={handleApplied}
        />
        <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
          <DialogContent className="border-g-hair text-g-text sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{t('Discard your changes?')}</DialogTitle>
              <DialogDescription className="text-g-muted">{t('The plan has changes that are not saved.')}</DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2">
              <button type="button" className="g-btn" onClick={() => setDiscardOpen(false)}>{t('Keep editing')}</button>
              <button type="button" className="g-btn border-missed/45 text-missed" onClick={leaveBuilder}>{t('Discard changes')}</button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <BoardToast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  // ---- List view ----
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="training-plans-section">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <p className="g-small g-muted m-0 min-w-0">{t('Multi-week plans you build once and schedule for any athlete or group.')}</p>
        <div className="flex min-w-0 flex-wrap gap-2">
          <button type="button" className="g-btn" onClick={() => setCalendarOpen(true)}>
            <UserRound aria-hidden="true" />
            {t('Save from an athlete’s calendar')}
          </button>
          <button type="button" className="g-btn g-btn-accent" onClick={() => openBuilder(emptyPlanDraft())} data-testid="plan-new">
            <Plus aria-hidden="true" />
            {t('New plan')}
          </button>
        </div>
      </div>

      {notice ? <PlanningNotice tone="success">{notice}</PlanningNotice> : null}
      {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}

      {loading ? (
        <GlassLoadingState label={t('Loading plans...')} />
      ) : plans.length === 0 ? (
        <GlassEmptyState
          icon={<Route />}
          title={t('Build a plan once, schedule it for anyone')}
          description={templates.length === 0
            ? t('A plan arranges your Library workouts across weeks (base, build, peak, taper). Create a few workouts first, then lay out the weeks here.')
            : t('A plan arranges your Library workouts across weeks (base, build, peak, taper). Apply it from a start date or count back from race day, and every athlete gets their own paces. One tap undoes it.')}
          action={(
            <>
              {templates.length === 0 ? (
                <button type="button" className="g-btn" onClick={onOpenWorkouts}>{t('Go to workouts')}</button>
              ) : null}
              <button type="button" className="g-btn g-btn-accent" onClick={() => openBuilder(emptyPlanDraft())}>{t('New plan')}</button>
              <button type="button" className="g-btn" onClick={() => setCalendarOpen(true)}>{t('Save from an athlete’s calendar')}</button>
            </>
          )}
        />
      ) : (
        <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:gap-4 xl:grid-cols-3" data-testid="plan-list">
          {plans.map((plan) => {
            const totals = planTotals(plan, templatesById);
            return (
              <li key={plan.planId} className="g-card g-glass flex min-w-0 flex-col gap-3 p-[18px] lg:p-5" data-testid="plan-card">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <h2 className="g-h3 m-0 break-words">{plan.name}</h2>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      {plan.goal ? <span className="g-badge g-badge-plain">{plan.goal}</span> : null}
                      {plan.level ? <span className="g-small g-muted">{levelLabel(plan.level)}</span> : null}
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="g-icon-btn shrink-0" aria-label={t('More actions for {name}', { name: plan.name })}>
                        <MoreHorizontal aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="z-[60] w-44">
                      <DropdownMenuItem onSelect={() => openBuilder(draftFromPlan(plan))}>{t('Edit')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void duplicate(plan)}>{t('Duplicate')}</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setDeleteTarget(plan)} variant="destructive">{t('Delete')}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <PhaseStrip plan={plan} />

                <p className="g-small g-sub m-0 g-num">
                  <bdi>{tn(plan.weeks, '{count} week', '{count} weeks')}</bdi>
                  {' · '}<bdi>{tn(plan.sessionCount, '{count} session', '{count} sessions')}</bdi>
                  {totals.meters > 0 ? <>{' · '}<bdi>{formatPlanKm(totals)} {t('km')}</bdi></> : null}
                </p>
                {plan.description ? <p className="g-small g-muted m-0 line-clamp-2 break-words">{plan.description}</p> : null}

                <div className="mt-auto flex min-w-0 flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="g-btn g-btn-accent"
                    disabled={plan.sessionCount === 0}
                    aria-label={t('Apply {name}', { name: plan.name })}
                    onClick={() => setApplyPlan(plan)}
                  >
                    <CalendarPlus aria-hidden="true" />
                    {t('Apply')}
                  </button>
                  <button type="button" className="g-btn" onClick={() => openBuilder(draftFromPlan(plan))}>{t('Edit')}</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <TrainingPlanApplyDialog
        open={applyPlan !== null}
        onOpenChange={(open) => (!open ? setApplyPlan(null) : null)}
        plan={applyPlan}
        athletes={athletes}
        groups={groups}
        onApplied={handleApplied}
      />

      <FromCalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        athletes={athletes}
        onCreated={(plan) => {
          setCalendarOpen(false);
          void loadPlans();
          openBuilder(draftFromPlan(plan));
          if (plan.skippedCount) {
            setNotice(tn(plan.skippedCount, '{count} workout could not be copied because it no longer exists.', '{count} workouts could not be copied because they no longer exist.'));
          }
        }}
      />

      <Dialog open={deleteTarget !== null} onOpenChange={(open) => (!open ? setDeleteTarget(null) : null)}>
        <DialogContent className="border-g-hair text-g-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Delete plan?')}</DialogTitle>
            <DialogDescription className="text-g-muted break-words">
              {t('“{name}” will be deleted. Workouts already scheduled from it stay on the calendar.', { name: deleteTarget?.name ?? '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => setDeleteTarget(null)}>{t('Cancel')}</button>
            <button type="button" className="g-btn border-missed/45 text-missed" onClick={() => void confirmDelete()} disabled={busy}>
              {busy ? t('Deleting...') : t('Delete plan')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BoardToast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

const PHASE_TONE: Record<string, string> = {
  base: 'bg-planned/50',
  build: 'bg-planned',
  peak: 'bg-actual',
  taper: 'bg-partial',
  recovery: 'bg-g-hair-strong',
  race: 'bg-missed',
};

/** One bar per week coloured by phase, so the shape of the plan reads at a glance. */
function PhaseStrip({ plan }: { plan: TrainingPlan }) {
  const phaseByWeek = new Map(plan.weekDetails.map((week) => [week.week, week.phase]));
  const labels = Array.from(new Set(plan.weekDetails.map((week) => week.phase).filter(Boolean)));
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex h-2 min-w-0 gap-0.5" role="img" aria-label={labels.length ? labels.map((phase) => phaseLabel(phase)).join(' · ') : t('No phases set')}>
        {Array.from({ length: plan.weeks }, (_, index) => {
          const phase = phaseByWeek.get(index + 1) ?? '';
          return <span key={index} className={`min-w-0 flex-1 rounded-full ${PHASE_TONE[phase] ?? 'bg-white/10'}`} />;
        })}
      </div>
      {labels.length > 0 ? (
        <span className="g-small g-muted min-w-0 truncate">{labels.map((phase) => phaseLabel(phase)).join(' · ')}</span>
      ) : null}
    </div>
  );
}

type FromCalendarDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athletes: ReadonlyArray<Athlete>;
  onCreated: (plan: TrainingPlan) => void;
};

function FromCalendarDialog({ open, onOpenChange, athletes, onCreated }: FromCalendarDialogProps) {
  const { clubId, coachEmail } = getPlanningSession();
  const [athleteId, setAthleteId] = useState('');
  const [name, setName] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const gateRef = useRef(createAsyncActionGate());
  const sorted = useMemo(
    () => [...athletes].sort((a, b) => scheduleAthleteName(a).localeCompare(scheduleAthleteName(b))),
    [athletes],
  );

  useEffect(() => {
    if (!open) return;
    const weekStart = startOfWeek(todayIsoDate());
    setAthleteId('');
    setName('');
    setDateFrom(addDaysIso(weekStart, -21));
    setDateTo(addDaysIso(weekStart, 6));
    setError('');
  }, [open]);

  const submit = () => gateRef.current.run(async () => {
    if (!athleteId) return setError(t('Choose an athlete.'));
    if (!name.trim()) return setError(t('Give the plan a name.'));
    if (!dateFrom || !dateTo || dateTo < dateFrom) return setError(t('Pick a valid date range.'));
    try {
      setBusy(true);
      setError('');
      const plan = await createTrainingPlanFromCalendar({ clubId, coachEmail, name: name.trim(), athleteId, dateFrom, dateTo });
      onCreated(plan);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-g-hair text-g-text sm:max-w-md" data-testid="plan-from-calendar">
        <DialogHeader>
          <DialogTitle>{t('Save from an athlete’s calendar')}</DialogTitle>
          <DialogDescription className="text-g-muted">
            {t('Turn the workouts you scheduled for one athlete into a reusable plan. Their personal paces are not copied.')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-3">
          <label className="g-field">
            <span className="g-field-label">{t('Athlete')}</span>
            <AppSelect value={athleteId} onChange={(selectedValue) => setAthleteId(selectedValue)}>
              <option value="">{t('Choose an athlete')}</option>
              {sorted.map((athlete) => (
                <option key={athlete.athleteId} value={athlete.athleteId}>{scheduleAthleteName(athlete)}</option>
              ))}
            </AppSelect>
          </label>
          <label className="g-field">
            <span className="g-field-label">{t('Plan name')}</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className={INPUT_CLASS} />
          </label>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="g-field">
              <span className="g-field-label">{t('From')}</span>
              <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className={INPUT_CLASS} dir="ltr" />
            </label>
            <label className="g-field">
              <span className="g-field-label">{t('To')}</span>
              <input type="date" value={dateTo} min={dateFrom} onChange={(event) => setDateTo(event.target.value)} className={INPUT_CLASS} dir="ltr" />
            </label>
          </div>
          <p className="g-small g-muted m-0">{t('Week 1 is the Sunday-to-Saturday week that contains the first date. Up to 24 weeks.')}</p>
          {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
        </div>
        <DialogFooter className="gap-2">
          <button type="button" className="g-btn" onClick={() => onOpenChange(false)}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-accent" onClick={() => void submit()} disabled={busy}>
            {busy ? t('Saving...') : t('Create plan')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { t, tn } from '../../i18n/i18n.ts';
import type { Athlete, AthleteGroup, TrainingPlan, TrainingPlanApplyResponse } from '../../api/planning-contracts';
import { applyTrainingPlan } from '../../api/training-plans';
import { toApiError } from '../../api/client';
import { getPlanningSession } from '../../planning-session';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import { KeyValueRow, SegmentedControl } from '../glass';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { DayPicker } from './DayPicker';
import { PlanningNotice } from './WorkoutStructureBar';
import { todayIsoDate } from './assignment-board';
import { formatDayLabel } from './schedule-weeks';
import { scheduleAthleteName } from './schedule-dialog-state';
import {
  buildPlanApplyRequest,
  createPlanApplyForm,
  describePlanRange,
  isPlanPreviewBlocked,
  planApplyPreviewKey,
  togglePlanApplyAthlete,
  validatePlanApplyForm,
  type PlanApplyForm,
} from './training-plan-state';

// Apply sheet: who, where the plan is anchored (its first week or the race date), a live preview with
// the day range and clashes, then confirm. The preview is the server's dry run, so it matches the result.

const MAX_LISTED_CONFLICTS = 6;

type TrainingPlanApplyDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: TrainingPlan | null;
  athletes: ReadonlyArray<Athlete>;
  groups: ReadonlyArray<AthleteGroup>;
  onApplied: (plan: TrainingPlan, result: TrainingPlanApplyResponse) => void;
};

export function TrainingPlanApplyDialog({ open, onOpenChange, plan, athletes, groups, onApplied }: TrainingPlanApplyDialogProps) {
  const { clubId, coachEmail } = getPlanningSession();
  const today = todayIsoDate();
  const [form, setForm] = useState<PlanApplyForm>(() => createPlanApplyForm(today));
  const [preview, setPreview] = useState<{ key: string; response: TrainingPlanApplyResponse } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [error, setError] = useState('');
  const [applying, setApplying] = useState(false);
  const gateRef = useRef(createAsyncActionGate());

  useEffect(() => {
    if (!open) return;
    setForm(createPlanApplyForm(todayIsoDate()));
    setPreview(null);
    setError('');
  }, [open, plan?.planId]);

  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => scheduleAthleteName(a).localeCompare(scheduleAthleteName(b))),
    [athletes],
  );
  const sortedGroups = useMemo(() => [...groups].sort((a, b) => a.name.localeCompare(b.name)), [groups]);
  const formError = validatePlanApplyForm(form);
  const key = planApplyPreviewKey(form);

  // Live preview: the server's dry run for the current choices.
  useEffect(() => {
    if (!open || !plan || formError) {
      setPreview(null);
      setPreviewLoading(false);
      return undefined;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setError('');
    const timer = setTimeout(() => {
      applyTrainingPlan(plan.planId, buildPlanApplyRequest(form, { clubId, coachEmail }, true))
        .then((response) => {
          if (!cancelled) setPreview({ key, response });
        })
        .catch((err) => {
          if (!cancelled) {
            setPreview(null);
            setError(toApiError(err).message);
          }
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.planId, key, formError]);

  const currentPreview = preview && preview.key === key ? preview.response : null;
  const blocked = isPlanPreviewBlocked(currentPreview) || previewLoading || Boolean(formError);

  const confirm = () => gateRef.current.run(async () => {
    if (!plan || blocked) return;
    try {
      setApplying(true);
      setError('');
      const result = await applyTrainingPlan(plan.planId, buildPlanApplyRequest(form, { clubId, coachEmail }, false));
      onOpenChange(false);
      onApplied(plan, result);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setApplying(false);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-g-hair text-g-text sm:max-w-lg" data-testid="plan-apply-dialog">
        <DialogHeader>
          <DialogTitle>{t('Apply plan')}</DialogTitle>
          <DialogDescription className="text-g-muted break-words">{plan?.name ?? ''}</DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <span className="g-field-label">{t('Apply to')}</span>
            <SegmentedControl
              ariaLabel={t('Apply to')}
              value={form.mode}
              onChange={(mode) => setForm({ ...form, mode })}
              options={[
                { value: 'athletes', label: t('Athletes') },
                { value: 'group', label: t('Group') },
              ]}
              className="g-seg-touch self-start"
            />
          </div>

          {form.mode === 'athletes' ? (
            athletes.length === 0 ? (
              <p className="g-small g-muted m-0">{t('No athletes yet. Add athletes on the Athletes page, then schedule.')}</p>
            ) : (
              <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
                <legend className="sr-only">{t('Athletes')}</legend>
                <div className="flex max-h-48 min-w-0 flex-col gap-1 overflow-y-auto rounded-g-md border border-g-hair bg-black/20 p-1.5">
                  {sortedAthletes.map((athlete) => (
                    <label key={athlete.athleteId} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-g-sm px-2.5 py-1.5 hover:bg-white/5">
                      <input
                        type="checkbox"
                        checked={form.athleteIds.includes(athlete.athleteId)}
                        onChange={(event) => setForm(togglePlanApplyAthlete(form, athlete.athleteId, event.target.checked))}
                        className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                      />
                      <span className="min-w-0 truncate text-sm text-g-text">{scheduleAthleteName(athlete)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )
          ) : sortedGroups.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No groups yet.')}</p>
          ) : (
            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="sr-only">{t('Group')}</legend>
              <div className="flex max-h-48 min-w-0 flex-col gap-1.5 overflow-y-auto">
                {sortedGroups.map((group) => (
                  <label
                    key={group.groupId}
                    className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border px-3.5 py-2 ${form.groupId === group.groupId ? 'border-g-accent/50 bg-actual/10' : 'border-g-hair bg-white/[0.03] hover:bg-white/5'}`}
                  >
                    <input
                      type="radio"
                      name="plan-apply-group"
                      value={group.groupId}
                      checked={form.groupId === group.groupId}
                      onChange={(event) => setForm({ ...form, groupId: event.target.value })}
                      className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm text-g-text">{group.name}</span>
                    <span className="g-small g-muted g-num shrink-0">{tn(group.memberCount, '{count} member', '{count} members')}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="flex min-w-0 flex-col gap-2">
            <span className="g-field-label">{t('Plan timing')}</span>
            <SegmentedControl
              ariaLabel={t('Plan timing')}
              value={form.anchor}
              onChange={(anchor) => setForm({ ...form, anchor })}
              options={[
                { value: 'start', label: t('Starts on') },
                { value: 'end', label: t('Ends on race day') },
              ]}
              className="g-seg-touch self-start"
            />
            <p className="g-small g-muted m-0">
              {form.anchor === 'start'
                ? t('Week 1 starts on the Sunday of the week you pick.')
                : t('The plan’s last session lands on the race date, so the taper falls in the right place.')}
            </p>
          </div>

          <DayPicker
            label={form.anchor === 'start' ? t('Start day') : t('Race date')}
            value={form.date}
            onChange={(date) => setForm({ ...form, date })}
            today={today}
          />

          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={form.skipPast}
              onChange={(event) => setForm({ ...form, skipPast: event.target.checked })}
              className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
            />
            <span className="text-sm text-g-text">{t('Skip sessions that are already in the past')}</span>
          </label>

          <div className="g-tile flex min-w-0 flex-col gap-3" data-testid="plan-apply-preview" aria-live="polite">
            <span className="g-label">{t('Preview')}</span>
            {formError ? (
              <p className="g-small g-muted m-0">{formError}</p>
            ) : previewLoading && !currentPreview ? (
              <p className="g-small g-muted m-0">{t('Checking the calendar...')}</p>
            ) : currentPreview ? (
              <PreviewBody preview={currentPreview} />
            ) : null}
          </div>

          {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
        </div>

        <DialogFooter className="gap-2">
          <button type="button" className="g-btn" onClick={() => onOpenChange(false)}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-accent" disabled={blocked || applying} onClick={() => void confirm()} data-testid="plan-apply-confirm">
            {applying
              ? t('Scheduling...')
              : currentPreview && currentPreview.totalAssignments > 0
                ? tn(currentPreview.totalAssignments, 'Schedule {count} workout', 'Schedule {count} workouts')
                : t('Schedule plan')}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({ preview }: { preview: TrainingPlanApplyResponse }) {
  const range = describePlanRange(preview);
  const listed = preview.conflicts.slice(0, MAX_LISTED_CONFLICTS);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <KeyValueRow label={t('Workouts to schedule')} value={<span className="g-num"><bdi>{preview.totalAssignments}</bdi></span>} />
        <KeyValueRow label={t('Athletes')} value={<span className="g-num"><bdi>{preview.athleteCount}</bdi></span>} />
        {range ? <KeyValueRow label={t('Days')} value={range} /> : null}
        {preview.planStartDate ? <KeyValueRow label={t('Week 1 starts')} value={formatDayLabel(preview.planStartDate)} /> : null}
        {preview.skippedPastCount > 0 ? (
          <KeyValueRow label={t('Left out (past)')} value={<span className="g-num"><bdi>{preview.skippedPastCount}</bdi></span>} />
        ) : null}
        {preview.skippedDuplicateCount > 0 ? (
          <KeyValueRow label={t('Already scheduled')} value={<span className="g-num"><bdi>{preview.skippedDuplicateCount}</bdi></span>} />
        ) : null}
      </div>

      {preview.weekdaysShifted ? (
        <PlanningNotice tone="info">
          {t('The race date is on a different weekday than the plan’s last session, so every session moves by the same number of days.')}
        </PlanningNotice>
      ) : null}

      {preview.problems.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-1.5" data-testid="plan-apply-problems">
          <PlanningNotice tone="error">{t('This plan cannot be scheduled yet:')}</PlanningNotice>
          <ul className="m-0 flex list-disc flex-col gap-1 ps-5 text-sm text-g-text-2">
            {preview.problems.slice(0, 5).map((problem, index) => (
              <li key={`${problem.code}-${index}`} className="break-words">
                {problem.date ? `${formatDayLabel(problem.date)} · ` : ''}{problem.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!preview.problems.length && preview.totalAssignments === 0 ? (
        <p className="g-small g-muted m-0">{t('Nothing new to schedule for these choices.')}</p>
      ) : null}

      {preview.conflicts.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-1.5" data-testid="plan-apply-conflicts">
          <p className="m-0 text-sm font-medium text-partial">
            {tn(preview.conflicts.length, '{count} day already has a workout. It stays, and the plan workout is added next to it.', '{count} days already have a workout. They stay, and the plan workouts are added next to them.')}
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-g-text-2">
            {listed.map((conflict) => (
              <li key={`${conflict.athleteId}-${conflict.date}`} className="break-words">
                {conflict.athleteName} · {formatDayLabel(conflict.date)} · {conflict.existingWorkoutName}
              </li>
            ))}
          </ul>
          {preview.conflicts.length > listed.length ? (
            <p className="g-small g-muted m-0">{t('and {count} more', { count: preview.conflicts.length - listed.length })}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck2, Plane } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { KeyValueRow, SegmentedControl } from '../glass';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { PlanningNotice, StepsStructureBar, formatWorkoutMeta } from './WorkoutStructureBar';
import { AthleteEstimateBreakdown } from './AthleteEstimateBreakdown';
import { DayPicker } from './DayPicker';
import { todayIsoDate } from './assignment-board';
import { formatDayLabel } from './schedule-weeks';
import {
  SCHEDULE_MODE_OPTIONS,
  buildScheduleEstimateRows,
  buildScheduleRequest,
  changeScheduleMode,
  createScheduleForm,
  describeGarminSendOutcome,
  describeScheduleRecipients,
  describeScheduledDone,
  resolveScheduleRecipients,
  scheduleAthleteName,
  scheduleConfirmLabel,
  schedulePreviewKey,
  sendableAssignments,
  toggleScheduleAthlete,
  validateScheduleForm,
  type GarminSendOutcome,
  type ScheduleEstimateRow,
  type ScheduleForm,
  type ScheduleSource,
} from './schedule-dialog-state';
import {
  assignPlannedWorkout,
  assignWorkoutTemplate,
  previewPlannedWorkoutAssignments,
  previewWorkoutTemplateAssignments,
  sendAssignmentToGarmin,
} from '../../api/coach';
import { toApiError } from '../../api/client';
import type {
  AssignedWorkout,
  Athlete,
  AthleteGroup,
  CreateWorkoutAssignmentRequest,
  WorkoutAssignmentPreviewItem,
} from '../../api/planning-contracts';
import { getPlanningSession } from '../../planning-session';
import { describeCoachDeliveryFailure } from '../../utils/garminDelivery';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import { useCalendarEvents } from '../calendar-events/useCalendarEvents';
import { describeUnavailableWarning, findUnavailableConflicts } from '../calendar-events/calendar-events';

// The one schedule dialog: day, athletes or a group, a per-athlete preview, confirm, and a done
// step with "Send to Garmin". A Library workout (kind "template") goes through the
// workout-template endpoints, so the coach never sees a planned-workout copy; an old planned
// workout (kind "planned") keeps its own endpoints.

const SELECT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';

function scheduleEndpoints(source: ScheduleSource) {
  return source.kind === 'template'
    ? {
      preview: (payload: CreateWorkoutAssignmentRequest) => previewWorkoutTemplateAssignments(source.id, payload),
      assign: (payload: CreateWorkoutAssignmentRequest) => assignWorkoutTemplate(source.id, payload),
    }
    : {
      preview: (payload: CreateWorkoutAssignmentRequest) => previewPlannedWorkoutAssignments(source.id, payload),
      assign: (payload: CreateWorkoutAssignmentRequest) => assignPlannedWorkout(source.id, payload),
    };
}

export type ScheduleWorkoutPanelProps = {
  form: ScheduleForm;
  onFormChange: (next: ScheduleForm) => void;
  /** The workout being scheduled (the picked one when workoutOptions is given). */
  source: ScheduleSource | null;
  /** Library workouts to pick from; leave out when the workout is already known. */
  workoutOptions?: ReadonlyArray<ScheduleSource>;
  athletes: ReadonlyArray<Athlete>;
  groups: ReadonlyArray<AthleteGroup>;
  recipientSummary: string;
  estimateRows: ReadonlyArray<ScheduleEstimateRow>;
  expandedAthleteIds: ReadonlySet<string>;
  onToggleEstimate: (athleteId: string) => void;
  today: string;
  /** Non-blocking: some of the athletes are marked unavailable on the chosen day. */
  unavailableWarning?: string;
};

/** Form part of the dialog (no Dialog wrapper, so it renders on its own in tests). */
export function ScheduleWorkoutPanel({
  form,
  onFormChange,
  source,
  workoutOptions,
  athletes,
  groups,
  recipientSummary,
  estimateRows,
  expandedAthleteIds,
  onToggleEstimate,
  today,
  unavailableWarning = '',
}: ScheduleWorkoutPanelProps) {
  const sortedAthletes = useMemo(
    () => [...athletes].sort((a, b) => scheduleAthleteName(a).localeCompare(scheduleAthleteName(b))),
    [athletes],
  );
  const sortedGroups = useMemo(() => [...groups].sort((a, b) => a.name.localeCompare(b.name)), [groups]);

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="schedule-workout-panel">
      {workoutOptions ? (
        <label className="g-field">
          <span className="g-field-label">{t('Workout')}</span>
          <select
            value={form.workoutId}
            onChange={(event) => onFormChange({ ...form, workoutId: event.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">{workoutOptions.length === 0 ? t('Your Library is empty') : t('Choose from your Library')}</option>
            {workoutOptions.map((option) => (
              <option key={option.id} value={option.id}>{option.code ? `${option.name} · ${option.code}` : option.name}</option>
            ))}
          </select>
        </label>
      ) : null}

      {source ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          <StepsStructureBar steps={source.steps} height={16} />
          <span className="g-small g-muted g-num">{formatWorkoutMeta(source.steps)}</span>
        </div>
      ) : null}

      <DayPicker
        label={t('Day')}
        value={form.scheduledDate}
        onChange={(date) => onFormChange({ ...form, scheduledDate: date })}
        today={today}
      />

      {unavailableWarning ? (
        <div
          className="flex min-w-0 items-start gap-2 rounded-g-md border border-partial/40 bg-partial/10 px-3 py-2.5 text-sm text-g-text"
          role="status"
          data-testid="schedule-unavailable-warning"
        >
          <Plane className="mt-0.5 h-4 w-4 shrink-0 text-partial" aria-hidden="true" />
          <span className="min-w-0 break-words">{unavailableWarning}</span>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-col gap-2">
        <span className="g-field-label">{t('Schedule for')}</span>
        <SegmentedControl
          ariaLabel={t('Schedule for')}
          value={form.mode}
          onChange={(mode) => onFormChange(changeScheduleMode(form, mode))}
          options={SCHEDULE_MODE_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
          className="g-seg-touch self-start"
        />
      </div>

      {athletes.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No athletes yet. Add athletes on the Athletes page, then schedule.')}</p>
      ) : null}

      {form.mode === 'single' && athletes.length > 0 ? (
        <label className="g-field">
          <span className="g-field-label">{t('Athlete')}</span>
          <select
            value={form.athleteId}
            onChange={(event) => onFormChange({ ...form, athleteId: event.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">{t('Choose an athlete')}</option>
            {sortedAthletes.map((athlete) => (
              <option key={athlete.athleteId} value={athlete.athleteId}>{scheduleAthleteName(athlete)}</option>
            ))}
          </select>
        </label>
      ) : null}

      {form.mode === 'multiple' && athletes.length > 0 ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="g-field-label mb-2">{t('Athletes')}</legend>
          <div className="flex max-h-56 min-w-0 flex-col gap-1 overflow-y-auto rounded-g-md border border-g-hair bg-black/20 p-1.5">
            {sortedAthletes.map((athlete) => (
              <label key={athlete.athleteId} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-g-sm px-2.5 py-1.5 hover:bg-white/5">
                <input
                  type="checkbox"
                  checked={form.athleteIds.includes(athlete.athleteId)}
                  onChange={(event) => onFormChange(toggleScheduleAthlete(form, athlete.athleteId, event.target.checked))}
                  className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                />
                <span className="min-w-0 truncate text-sm text-g-text">{scheduleAthleteName(athlete)}</span>
                <span className="g-small g-muted min-w-0 truncate">{athlete.email}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {form.mode === 'group' ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="g-field-label mb-2">{t('Group')}</legend>
          {sortedGroups.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No groups yet.')}</p>
          ) : (
            <div className="flex max-h-64 min-w-0 flex-col gap-1.5 overflow-y-auto">
              {sortedGroups.map((group) => (
                <label
                  key={group.groupId}
                  className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-g-md border px-3.5 py-2 ${form.groupId === group.groupId ? 'border-g-accent/50 bg-actual/10' : 'border-g-hair bg-white/[0.03] hover:bg-white/5'}`}
                >
                  <input
                    type="radio"
                    name="schedule-group"
                    value={group.groupId}
                    checked={form.groupId === group.groupId}
                    onChange={(event) => onFormChange({ ...form, groupId: event.target.value })}
                    className="h-4 w-4 shrink-0 accent-[var(--g-accent-strong)]"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-g-text">{group.name}</span>
                  <span className="g-small g-muted g-num shrink-0">{tn(group.memberCount, '{count} member', '{count} members')}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      ) : null}

      <div className="g-tile flex min-w-0 flex-col gap-3" data-testid="schedule-preview">
        <span className="g-label">{t('Preview')}</span>
        <div className="flex min-w-0 flex-col gap-1">
          <KeyValueRow
            label={t('Workout')}
            value={source ? (
              <span className="inline-flex min-w-0 max-w-[15rem] items-center gap-2 sm:max-w-xs">
                <span className="min-w-0 truncate">{source.name}</span>
                <WorkoutCodeChip code={source.code} />
              </span>
            ) : t('Not chosen')}
          />
          <KeyValueRow label={t('Day')} value={form.scheduledDate ? formatDayLabel(form.scheduledDate) : t('Not chosen')} />
          <KeyValueRow label={t('For')} value={recipientSummary} />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="g-small m-0 font-medium text-g-text-2">{t('Estimate per athlete')}</p>
          {estimateRows.length === 0 ? (
            <p className="g-small g-muted m-0">{t("Choose who it is for to see each athlete's estimate.")}</p>
          ) : (
            <div className="flex flex-col gap-1.5 text-xs">
              {estimateRows.map((row) => (
                <AthleteEstimateBreakdown
                  key={row.athleteId}
                  steps={row.steps}
                  base10kPaceSeconds={row.base10kPaceSeconds}
                  expanded={expandedAthleteIds.has(row.athleteId)}
                  onToggle={() => onToggleEstimate(row.athleteId)}
                  name={row.name}
                  summary={row.summary}
                  unavailable={row.unavailable}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export type ScheduleDonePanelProps = {
  workoutName: string;
  /** "Dana Levi · Thu, Oct 16". */
  summary: string;
  sendableCount: number;
  notice: { success: string; error: string } | null;
};

/** Done step: what was scheduled, then the Garmin send result once there is one. */
export function ScheduleDonePanel({ workoutName, summary, sendableCount, notice }: ScheduleDonePanelProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="schedule-done">
      <div className="g-tile flex min-w-0 items-center gap-3">
        <span className="g-state-icon shrink-0" aria-hidden="true">
          <CalendarCheck2 />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="g-h3 m-0 break-words">{workoutName}</p>
          <p className="g-small g-sub m-0 break-words">{summary}</p>
        </div>
      </div>
      {notice?.success ? <PlanningNotice tone="success">{notice.success}</PlanningNotice> : null}
      {notice?.error ? <PlanningNotice tone="error">{notice.error}</PlanningNotice> : null}
      {!notice && sendableCount > 0 ? (
        <p className="g-small g-muted m-0">{t("It's saved. Send it to Garmin now, or later from Scheduled workouts.")}</p>
      ) : null}
    </div>
  );
}

export type ScheduleWorkoutDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The workout to schedule; null with workoutOptions lets the coach pick one. */
  source: ScheduleSource | null;
  workoutOptions?: ReadonlyArray<ScheduleSource>;
  athletes: ReadonlyArray<Athlete>;
  groups: ReadonlyArray<AthleteGroup>;
  /** Athlete chosen when the dialog opens, e.g. from ?athleteId= (only pass one the list contains). */
  initialAthleteId?: string;
  /** B6: several athletes chosen when the dialog opens (roster multi-select); wins over initialAthleteId. */
  initialAthleteIds?: ReadonlyArray<string>;
  /** Day chosen when the dialog opens; today by default. */
  initialDate?: string;
  /** After the workout is scheduled (reload lists here). */
  onScheduled?: (assignments: AssignedWorkout[]) => void;
  /** After "Send to Garmin" from the done step. */
  onDelivered?: () => void;
};

type DoneState = {
  workoutName: string;
  summary: string;
  assignments: AssignedWorkout[];
};

export function ScheduleWorkoutDialog({
  open,
  onOpenChange,
  source,
  workoutOptions,
  athletes,
  groups,
  initialAthleteId,
  initialAthleteIds,
  initialDate,
  onScheduled,
  onDelivered,
}: ScheduleWorkoutDialogProps) {
  const { clubId, coachEmail } = getPlanningSession();
  const today = todayIsoDate();
  const [form, setForm] = useState<ScheduleForm>(() => createScheduleForm());
  const [previewItems, setPreviewItems] = useState<WorkoutAssignmentPreviewItem[]>([]);
  const [previewError, setPreviewError] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [done, setDone] = useState<DoneState | null>(null);
  const [sending, setSending] = useState(false);
  const [sendNotice, setSendNotice] = useState<{ success: string; error: string } | null>(null);
  const submitGateRef = useRef(createAsyncActionGate());

  // Every opening starts fresh: the known workout, today (or the given day) and the given athlete.
  useEffect(() => {
    if (!open) return;
    setForm(createScheduleForm({
      workoutId: source?.id ?? '',
      scheduledDate: initialDate || today,
      athleteId: initialAthleteId ?? '',
      athleteIds: initialAthleteIds,
    }));
    setPreviewItems([]);
    setPreviewError('');
    setExpanded(new Set());
    setError('');
    setDone(null);
    setSendNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, source?.id]);

  const selectedSource = useMemo(
    () => source ?? workoutOptions?.find((option) => option.id === form.workoutId) ?? null,
    [form.workoutId, source, workoutOptions],
  );
  const recipients = useMemo(() => resolveScheduleRecipients(form, athletes, groups), [athletes, form, groups]);
  const recipientSummary = describeScheduleRecipients(form, recipients, groups);
  const previewKey = schedulePreviewKey(form, recipients.length);

  // Scheduling on a day an athlete marked unavailable is allowed; the coach just gets a heads-up.
  const { events: dayEvents } = useCalendarEvents(open ? { role: 'coach', clubId } : null, form.scheduledDate, form.scheduledDate);
  const unavailableWarning = useMemo(
    () => describeUnavailableWarning(findUnavailableConflicts(
      dayEvents,
      form.scheduledDate,
      recipients.map((athlete) => ({ athleteId: athlete.athleteId, name: scheduleAthleteName(athlete) })),
      groups,
    )),
    [dayEvents, form.scheduledDate, groups, recipients],
  );

  useEffect(() => {
    if (!open || !previewKey || !selectedSource) {
      setPreviewItems([]);
      setPreviewError('');
      return;
    }
    let cancelled = false;
    setPreviewItems([]);
    setPreviewError('');
    scheduleEndpoints(selectedSource)
      .preview(buildScheduleRequest(form, { clubId, coachEmail }))
      .then((response) => {
        if (!cancelled) setPreviewItems(response.items);
      })
      .catch((err) => {
        if (!cancelled) setPreviewError(toApiError(err).message);
      });
    return () => {
      cancelled = true;
    };
    // The key captures every form field the request uses; the source by identity, not object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clubId, coachEmail, open, previewKey, selectedSource?.kind, selectedSource?.id]);

  const estimateRows = useMemo(
    () => (selectedSource ? buildScheduleEstimateRows(recipients, previewItems, selectedSource.steps, previewError) : []),
    [previewError, previewItems, recipients, selectedSource],
  );

  const submit = () => submitGateRef.current.run(async () => {
    const problem = validateScheduleForm(form) || (recipients.length === 0 ? t('Choose who it is for.') : '');
    if (problem || !selectedSource) {
      setError(problem || t('Choose a workout.'));
      return;
    }
    try {
      setScheduling(true);
      setError('');
      const response = await scheduleEndpoints(selectedSource).assign(buildScheduleRequest(form, { clubId, coachEmail }));
      setDone({
        workoutName: selectedSource.name,
        summary: describeScheduledDone(recipientSummary, form.scheduledDate),
        assignments: response.items,
      });
      onScheduled?.(response.items);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setScheduling(false);
    }
  });

  const sendToGarmin = async () => {
    if (!done) return;
    const sendable = sendableAssignments(done.assignments);
    if (sendable.length === 0) return;
    try {
      setSending(true);
      const outcomes: GarminSendOutcome[] = await Promise.all(sendable.map(async (assignment) => {
        const who = athletes.find((athlete) => athlete.athleteId === assignment.athleteId);
        const name = who ? scheduleAthleteName(who) : assignment.athleteEmail;
        try {
          const response = await sendAssignmentToGarmin(assignment.assignedWorkoutId);
          return {
            ok: response.deliveryStatus !== 'failed',
            who: name,
            message: describeCoachDeliveryFailure(response.lastDeliveryErrorCode).label,
          };
        } catch (err) {
          return { ok: false, who: name, message: toApiError(err).message };
        }
      }));
      setSendNotice(describeGarminSendOutcome(outcomes));
      onDelivered?.();
    } finally {
      setSending(false);
    }
  };

  const sendableCount = done ? sendableAssignments(done.assignments).length : 0;
  const title = done
    ? t('Workout scheduled.')
    : selectedSource && !workoutOptions ? t('Schedule {name}', { name: selectedSource.name }) : t('Schedule workout');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription className="text-g-muted">
            {done ? t('It is on their schedule.') : t('Pick a day and who it is for.')}
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <ScheduleDonePanel workoutName={done.workoutName} summary={done.summary} sendableCount={sendableCount} notice={sendNotice} />
        ) : (
          <ScheduleWorkoutPanel
            form={form}
            onFormChange={(next) => {
              setForm(next);
              setError('');
            }}
            source={selectedSource}
            workoutOptions={workoutOptions}
            athletes={athletes}
            groups={groups}
            recipientSummary={recipientSummary}
            unavailableWarning={unavailableWarning}
            estimateRows={estimateRows}
            expandedAthleteIds={expanded}
            onToggleEstimate={(athleteId) => setExpanded((current) => {
              const next = new Set(current);
              if (next.has(athleteId)) next.delete(athleteId);
              else next.add(athleteId);
              return next;
            })}
            today={today}
          />
        )}

        {!done && error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}

        <DialogFooter className="gap-2">
          {done ? (
            <>
              <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={sending}>
                {sendNotice || sendableCount === 0 ? t('Finish') : t('Later')}
              </button>
              {!sendNotice && sendableCount > 0 ? (
                <button type="button" className="g-btn g-btn-accent" onClick={() => void sendToGarmin()} disabled={sending}>
                  {sending ? t('Sending...') : sendableCount === 1 ? t('Send to Garmin now') : t('Send all to Garmin')}
                </button>
              ) : null}
            </>
          ) : (
            <>
              <button type="button" className="g-btn" onClick={() => onOpenChange(false)}>
                {t('Cancel')}
              </button>
              <button type="button" className="g-btn g-btn-accent" onClick={() => void submit()} disabled={scheduling}>
                {scheduleConfirmLabel(recipients.length, scheduling)}
              </button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

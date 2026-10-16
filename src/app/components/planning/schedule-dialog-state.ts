import type {
  AssignedWorkout,
  CreateWorkoutAssignmentRequest,
  PlanningOwnershipInput,
  WorkoutAssignmentPreviewItem,
  WorkoutStep,
} from '../../api/planning-contracts.ts';
import { t, tk, tn } from '../../i18n/i18n.ts';
import { calculateSmartWorkoutTotals, formatDistance, formatDuration, formatPace } from './workout-step-utils.ts';
import { formatDayLabel } from './schedule-weeks.ts';

// State for the one schedule dialog (ScheduleWorkoutDialog): which workout, which day, who it is
// for, the per-athlete preview and the "done" summary. The same rules serve the Library
// (workout-template endpoints), Scheduled Workouts and old planned workouts (planned-workout
// endpoints). Pure (no React) so the dialog rules are unit-tested.

export type ScheduleTargetMode = 'single' | 'multiple' | 'group';

/** template = a Library workout; planned = an old planned workout (kept for old data). */
export type ScheduleSourceKind = 'template' | 'planned';

export type ScheduleSource = {
  kind: ScheduleSourceKind;
  id: string;
  name: string;
  /** Short workout code (e.g. "INT · 6×800"), shown as a chip next to the name. */
  code?: string;
  steps: WorkoutStep[];
};

export type ScheduleForm = {
  workoutId: string;
  scheduledDate: string;
  mode: ScheduleTargetMode;
  athleteId: string;
  athleteIds: string[];
  groupId: string;
};

export const SCHEDULE_MODE_OPTIONS: ReadonlyArray<{ value: ScheduleTargetMode; label: string }> = [
  { value: 'single', label: tk('Athlete') },
  { value: 'multiple', label: tk('Athletes') },
  { value: 'group', label: tk('Group') },
];

type AthleteLike = {
  athleteId: string;
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  base10kPaceSeconds?: number | null;
};

type GroupLike = {
  groupId: string;
  name: string;
  memberAthleteIds?: string[] | null;
};

export function scheduleSourceFromTemplate(template: { templateId: string; name: string; code?: string; steps: WorkoutStep[] }): ScheduleSource {
  return { kind: 'template', id: template.templateId, name: template.name, code: template.code ?? '', steps: template.steps ?? [] };
}

export function scheduleSourceFromPlanned(planned: { plannedWorkoutId: string; name: string; code?: string; steps: WorkoutStep[] }): ScheduleSource {
  return { kind: 'planned', id: planned.plannedWorkoutId, name: planned.name, code: planned.code ?? '', steps: planned.steps ?? [] };
}

export function scheduleAthleteName(athlete: AthleteLike): string {
  const full = `${athlete.firstName ?? ''} ${athlete.lastName ?? ''}`.trim();
  return athlete.displayName?.trim() || full || athlete.email?.trim() || t('Athlete');
}

/** A fresh form: one athlete mode, with the workout, day and athlete the caller already knows. */
export function createScheduleForm(
  init: Partial<Pick<ScheduleForm, 'workoutId' | 'scheduledDate' | 'athleteId'>> & { athleteIds?: ReadonlyArray<string> } = {},
): ScheduleForm {
  // Several athletes open in "Athletes" mode (one request with athleteIds); one stays "Athlete".
  const ids = [...new Set((init.athleteIds ?? []).filter(Boolean))];
  if (ids.length > 1) {
    return { workoutId: init.workoutId ?? '', scheduledDate: init.scheduledDate ?? '', mode: 'multiple', athleteId: '', athleteIds: ids, groupId: '' };
  }
  return {
    workoutId: init.workoutId ?? '',
    scheduledDate: init.scheduledDate ?? '',
    mode: 'single',
    athleteId: ids[0] ?? init.athleteId ?? '',
    athleteIds: [],
    groupId: '',
  };
}

/** Switching between one athlete and several keeps the athletes already chosen. */
export function changeScheduleMode(form: ScheduleForm, mode: ScheduleTargetMode): ScheduleForm {
  if (mode === form.mode) return form;
  const carriedIds = form.mode === 'single'
    ? (form.athleteId ? [form.athleteId] : [])
    : form.mode === 'multiple' ? form.athleteIds : [];
  return {
    ...form,
    mode,
    athleteId: mode === 'single' && carriedIds.length === 1 ? carriedIds[0] : '',
    athleteIds: mode === 'multiple' ? carriedIds : [],
    groupId: '',
  };
}

export function toggleScheduleAthlete(form: ScheduleForm, athleteId: string, checked: boolean): ScheduleForm {
  const ids = new Set(form.athleteIds);
  if (checked) ids.add(athleteId);
  else ids.delete(athleteId);
  return { ...form, athleteIds: [...ids] };
}

/** The athletes the workout goes to, in roster order for several athletes and groups. */
export function resolveScheduleRecipients<T extends AthleteLike>(
  form: ScheduleForm,
  athletes: readonly T[],
  groups: readonly GroupLike[],
): T[] {
  if (form.mode === 'single') {
    const athlete = athletes.find((item) => item.athleteId === form.athleteId);
    return athlete ? [athlete] : [];
  }
  if (form.mode === 'multiple') {
    const ids = new Set(form.athleteIds);
    return athletes.filter((athlete) => ids.has(athlete.athleteId));
  }
  const group = groups.find((item) => item.groupId === form.groupId);
  if (!group) return [];
  const members = new Set(group.memberAthleteIds ?? []);
  return athletes.filter((athlete) => members.has(athlete.athleteId));
}

/** "Dana Levi", "3 athletes", "Track group · 5 athletes". */
export function describeScheduleRecipients(form: ScheduleForm, recipients: readonly AthleteLike[], groups: readonly GroupLike[]): string {
  const count = recipients.length;
  const athletes = tn(count, '{count} athlete', '{count} athletes');
  if (form.mode === 'single') return count === 1 ? scheduleAthleteName(recipients[0]) : t('No athlete chosen');
  if (form.mode === 'multiple') return count > 0 ? athletes : t('No athletes chosen');
  const group = groups.find((item) => item.groupId === form.groupId);
  return group ? t('{group} · {athletes}', { group: group.name, athletes }) : t('No group chosen');
}

/** '' when the form can be sent; otherwise the first thing still missing, in reading order. */
export function validateScheduleForm(form: ScheduleForm): string {
  if (!form.workoutId.trim()) return t('Choose a workout.');
  if (!form.scheduledDate.trim()) return t('Choose a day.');
  if (form.mode === 'single' && !form.athleteId.trim()) return t('Choose an athlete.');
  if (form.mode === 'multiple' && form.athleteIds.length === 0) return t('Choose at least one athlete.');
  if (form.mode === 'group' && !form.groupId.trim()) return t('Choose a group.');
  return '';
}

/** Body for both the planned-workout and the Library (workout-template) endpoints. */
export function buildScheduleRequest(form: ScheduleForm, owner: PlanningOwnershipInput): CreateWorkoutAssignmentRequest {
  return {
    clubId: owner.clubId,
    coachEmail: owner.coachEmail,
    scheduledDate: form.scheduledDate,
    athleteId: form.mode === 'single' ? form.athleteId : undefined,
    athleteIds: form.mode === 'multiple' ? form.athleteIds : undefined,
    groupId: form.mode === 'group' ? form.groupId : undefined,
  };
}

/** Changes whenever the preview must be fetched again; '' while the form is incomplete. */
export function schedulePreviewKey(form: ScheduleForm, recipientCount: number): string {
  if (validateScheduleForm(form) || recipientCount === 0) return '';
  return [form.workoutId, form.scheduledDate, form.mode, form.athleteId, [...form.athleteIds].sort().join(','), form.groupId].join('|');
}

export function scheduleConfirmLabel(recipientCount: number, busy: boolean): string {
  if (busy) return t('Scheduling...');
  return recipientCount > 1 ? t('Schedule for {count} athletes', { count: recipientCount }) : t('Schedule workout');
}

export type ScheduleEstimateRow = {
  athleteId: string;
  name: string;
  base10kPaceSeconds: number | null;
  /** "45:00 · 9.60 km · 4:41 /km", or why there is no estimate. */
  summary: string;
  hasEstimate: boolean;
  /** Set when the server preview is missing for this athlete (shown instead of the breakdown). */
  unavailable: string | null;
  steps: WorkoutStep[];
};

export function formatEstimateParts(totalSeconds: number, totalMeters: number, averagePace: string): string {
  const parts: string[] = [];
  if (totalSeconds > 0) parts.push(formatDuration(totalSeconds));
  if (totalMeters > 0) parts.push(formatDistance(totalMeters));
  if (averagePace && averagePace !== '—') parts.push(averagePace);
  return parts.join(' · ');
}

const noEstimate = () => t('Open steps do not have estimated distance or time.');

/** One preview row per recipient from the server preview (resolved steps for that athlete). */
export function buildScheduleEstimateRows(
  recipients: readonly AthleteLike[],
  previewItems: readonly WorkoutAssignmentPreviewItem[],
  fallbackSteps: WorkoutStep[],
  previewError = '',
): ScheduleEstimateRow[] {
  return recipients.map((athlete) => {
    const preview = previewItems.find((item) => item.athleteId === athlete.athleteId);
    if (!preview) {
      return {
        athleteId: athlete.athleteId,
        name: scheduleAthleteName(athlete),
        base10kPaceSeconds: null,
        summary: noEstimate(),
        hasEstimate: false,
        unavailable: previewError || noEstimate(),
        steps: fallbackSteps,
      };
    }
    const base10kPaceSeconds = athlete.base10kPaceSeconds ?? null;
    const totals = calculateSmartWorkoutTotals(preview.resolvedSteps, { base10kPaceSeconds });
    const averagePace = totals.canComputeReliableAveragePace
      ? formatPace((totals.totalSeconds / totals.totalMeters) * 1000)
      : '—';
    const hasEstimate = totals.totalSeconds > 0 || totals.totalMeters > 0;
    return {
      athleteId: athlete.athleteId,
      name: scheduleAthleteName(athlete),
      base10kPaceSeconds,
      summary: hasEstimate ? formatEstimateParts(totals.totalSeconds, totals.totalMeters, averagePace) : noEstimate(),
      hasEstimate,
      unavailable: null,
      steps: preview.resolvedSteps,
    };
  });
}

/** Scheduled workouts that can still go to Garmin. */
export function sendableAssignments<T extends Pick<AssignedWorkout, 'status' | 'deliveryStatus'>>(assignments: readonly T[]): T[] {
  return assignments.filter(
    (assignment) => assignment.status === 'assigned' && (assignment.deliveryStatus === 'not_sent' || assignment.deliveryStatus === 'failed'),
  );
}

/** "Dana Levi · Thu, Oct 16". */
export function describeScheduledDone(recipientSummary: string, scheduledDate: string): string {
  return [recipientSummary, formatDayLabel(scheduledDate)].filter(Boolean).join(' · ');
}

export type GarminSendOutcome = { ok: boolean; who: string; message: string };

/** Notice after "Send to Garmin" from the done step. */
export function describeGarminSendOutcome(outcomes: readonly GarminSendOutcome[]): { success: string; error: string } {
  const sent = outcomes.filter((outcome) => outcome.ok).length;
  const failed = outcomes.filter((outcome) => !outcome.ok);
  return {
    success: sent > 0 ? tn(sent, 'Sent {count} workout to Garmin.', 'Sent {count} workouts to Garmin.') : '',
    error: failed.length > 0
      ? t('{sent} sent, {failed} failed. {who}: {message}', { sent, failed: failed.length, who: failed[0].who, message: failed[0].message })
      : '',
  };
}

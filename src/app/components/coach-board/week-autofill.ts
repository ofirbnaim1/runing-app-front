import type {
  WeekAutofillAthleteContext,
  WeekAutofillApplyRun,
  WeekAutofillRunTarget,
  WorkoutStep,
} from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { isKeyByDefault } from '../planning/key-session.ts';
import { describeSteps } from '../planning/workout-description.ts';
import { buildRaceDayPlans, isRaceDayAssignment, raceDayKm, type RaceDayEdit, type RaceDayPlan } from './race-plan.ts';

// Week autofill ("השלמת שבוע אוטומטית"): a pure engine that fills the gap between an athlete's weekly
// target and what is already planned with easy runs (one long run, the rest spread over free days,
// doubles only for big weeks). Rules R1-R10 follow the shared contract with the backend. Nothing here
// is saved: the board shows the result as ghost chips until the coach approves.

export const MIN_RUN_KM = 5;
export const MAX_LONG_KM = 32;
export const LONG_RUN_SHARE = 0.26;
export const LONG_RUN_MAX_MINUTES = 165;
export const EASY_RUN_CAP_SHARE = 0.2;
/** An easy day is at most this share of the week's long run, or EASY_RUN_CAP_SHARE of the week when that is higher. */
export const EASY_OF_LONG_SHARE = 0.6;
export const DOUBLES_MIN_TARGET_KM = 100;
export const QUALITY_WARN_SHARE = 0.3;
export const TARGET_JUMP_WARN_RATIO = 1.1;
export const AFTER_HARD_WEIGHT = 0.7;
/** The easy run on the day before or after a race is short. */
export const NEXT_TO_RACE_WEIGHT = 0.5;
/** No long run this many days before a race. */
export const LONG_CLEAR_DAYS = 3;
export const BALANCE_TOLERANCE_KM = 1;

export type AutofillKind = 'easy' | 'long' | 'quality';
export type AutofillSlot = 'single' | 'morning' | 'evening';
export type AutofillTarget = WeekAutofillRunTarget;
export type AutofillWarningCode = 'quality_over_30' | 'target_jump' | 'cannot_place' | 'missing_pace';

export type AutofillWarning = { code: AutofillWarningCode };

export type AutofillSuggestion = {
  id: string;
  date: string;
  km: number;
  kind: AutofillKind;
  slot: AutofillSlot;
  target: AutofillTarget;
  /** The coach edited or dragged it: it stays and the rest rebalance around it (R10). */
  locked: boolean;
  /**
   * The coach dropped it on a day (drag): it stays on that day even when the day already holds a run, and is approved
   * next to it (owner 2026-11-28 and 2026-12-05: a drop on a day with a run adds, never refuses).
   */
  pinned?: boolean;
  /** A quality session the week proposal picked: its code and type (easy and long runs have none). */
  code?: string;
  workoutType?: string;
  /** The Library workout a quality pick assigns on approve. */
  templateId?: string;
  name?: string;
  /** Why the proposal picked this quality session (the ladder step). */
  why?: string;
  /** The coach's own version of the quality pick for this athlete (the builder): assigned instead, the Library unchanged. */
  custom?: QualityCustom;
  /** The Library workouts this pick could be shared as with other athletes: the pick, then the step below it. */
  groupOptions?: string[];
};

/** A quality pick reshaped in the builder for one athlete: sent as the assign's adjustment. */
/** `notes`: the coach's notes for this athlete, sent with the assign; left out keeps the Library workout's notes. */
export type QualityCustom = { steps: WorkoutStep[]; name: string; code: string; notes?: string };

export type ProposalMode = 'normal' | 'light' | 'no_quality' | 'break';

/** What the week proposal adds to an athlete's result: the phase and the reason, shown to the coach only. */
export type WeekProposalInfo = {
  phase: string;
  reason: string;
  mode: ProposalMode;
  /** Planned km of the proposed week (the engine's volume, at most the coach's target). */
  volumeKm: number;
  /** Something the coach should look at before approving (pain, no history): never in "approve all ready". */
  review: string[];
  /** Notes only, no action needed. */
  notes: string[];
  /** "Why this week": the phase, the volume, the long run and the quality count, one line each. */
  whyLines: string[];
  /** The week was built from the approved season plan: which week of it. */
  season?: { weekNumber: number; totalWeeks: number; raceName: string; /** The plan's km for this week: what the proposed week is measured against. */ plannedKm?: number | null } | null;
};

/** The slice of an assignment the engine reads (an AssignedWorkout satisfies it). */
export type AutofillAssignment = {
  assignedWorkoutId: string;
  athleteId?: string;
  scheduledDate: string;
  status?: string | null;
  executionStatus?: unknown;
  workoutType?: string | null;
  code?: string | null;
  origin?: string | null;
  deliveryStatus?: string | null;
  estimatedDistanceMeters?: number | null;
};

export type AthleteLocks = {
  runs: AutofillSuggestion[];
  /** Days the coach deleted a suggestion from: nothing is suggested there again. */
  skipDates: string[];
  /** Race-day plans the coach edited, by race date. */
  races?: Record<string, RaceDayEdit>;
  /** The week proposal's quality sessions once the coach changed one: the engine keeps exactly these. */
  quality?: QualityLock[];
};

/** A quality session the coach kept or changed in the week proposal. */
export type QualityLock = {
  date: string;
  templateId: string;
  /** The coach changed it (🔒); the others were frozen as proposed. */
  locked: boolean;
  why?: string;
  custom?: QualityCustom;
};

export const EMPTY_LOCKS: AthleteLocks = { runs: [], skipDates: [] };

export type AutofillStatus = 'ok' | 'no_target' | 'no_gap' | 'no_room';

/** A gap under 5 km is closed by lengthening one approved autofill run (sent to the watch or not). */
export type AutofillExtension = {
  assignmentId: string;
  date: string;
  kind: AutofillKind;
  fromKm: number;
  toKm: number;
  /** Already on the watch: saving it replaces the workout there too. */
  sent: boolean;
};

export type AutofillResult = {
  athleteId: string;
  status: AutofillStatus;
  targetKm: number | null;
  /** `targetKm` is only the proposal's volume: the coach set no target this week. */
  targetIsProposal?: boolean;
  /** Σ km of live assignments that are not autofill runs (the "quality" part of the week). */
  plannedQualityKm: number;
  /** Live quality assignments this week, and how many of them were run (completed or partial). */
  qualityCount: number;
  qualityDoneCount: number;
  /** Σ km of live assignments already approved from autofill (and not being replaced). */
  plannedAutofillKm: number;
  unplannedKm: number;
  /** Σ km of the suggestions, locked ones included. */
  suggestedKm: number;
  gapKm: number;
  suggestions: AutofillSuggestion[];
  warnings: AutofillWarning[];
  /** Approved autofill runs no longer matching the target (|Σ planned - target| >= 1) and still replaceable. */
  unbalanced: boolean;
  /** Future autofill runs that were not sent to Garmin: what "rebalance" cancels and recomputes. */
  removableIds: string[];
  /** Set when the gap is too small for a new run (under 5 km): the run to lengthen instead. */
  extension: AutofillExtension | null;
  /** Race days still to plan this week (a plan to approve, or a marker when the goal or distance is missing). */
  racePlans: RaceDayPlan[];
  /** Km the week's unplanned race days add (the race, and the warm-up of an offered plan). */
  raceKm: number;
  /** Set when the week proposal built this week (quality, long and easy runs). */
  proposal?: WeekProposalInfo;
  /** Km of the target left out: the free days could not take them without stretching a day past its cap. */
  droppedKm?: number;
};

// ---- dates ------------------------------------------------------------------------------------------

function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function addDays(iso: string, days: number): string {
  return new Date(toDate(iso).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** 0 = Sunday .. 6 = Saturday. */
export function dayIndex(iso: string): number {
  return toDate(iso).getUTCDay();
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

const dateOf = (value: string) => (value || '').slice(0, 10);

// ---- assignments ------------------------------------------------------------------------------------

export function isLiveAssignment(assignment: AutofillAssignment): boolean {
  if (assignment.status === 'cancelled') return false;
  const execution = typeof assignment.executionStatus === 'string' ? assignment.executionStatus : '';
  return execution !== 'cancelled' && !assignment.assignedWorkoutId.startsWith('pending:');
}

/** The athlete ran it: the backend matched an execution, fully or in part. */
export function isRunAssignment(assignment: AutofillAssignment): boolean {
  return assignment.executionStatus === 'completed' || assignment.executionStatus === 'partial' || assignment.status === 'completed';
}

export function isAutofillOrigin(assignment: AutofillAssignment): boolean {
  return assignment.origin === 'week_autofill';
}

/**
 * A quality workout for the week line's "N/M quality": the key-session types (threshold, intervals, …) by type or
 * code prefix. Not the long run (shown on its own), not easy or recovery runs, and never an approved autofill run.
 */
export function isQualityAssignment(assignment: AutofillAssignment): boolean {
  return !isAutofillOrigin(assignment) && !isLongAssignment(assignment) && isKeyByDefault(assignment.workoutType, assignment.code);
}

export function isLongAssignment(assignment: AutofillAssignment): boolean {
  return (assignment.workoutType ?? '').toLowerCase() === 'long' || /^(LONG|LNG)\b/i.test((assignment.code ?? '').trim());
}

function assignmentKm(assignment: AutofillAssignment): number {
  const meters = assignment.estimatedDistanceMeters;
  return typeof meters === 'number' && meters > 0 ? meters / 1000 : 0;
}

/**
 * The runs the coach chose to replace, as they stand now: a run cancelled, completed, sent or past since the toggle
 * drops out, so approving never sends the server an id it rejects ("Assignment … is not active", bug 2026-12-12).
 */
export function liveRemovableIds(chosen: readonly string[] | undefined, assignments: readonly AutofillAssignment[], today: string, weekStart: string): string[] | undefined {
  if (!chosen) return undefined;
  const removable = new Set(removableAutofillIds(assignments, today, weekStart));
  return chosen.filter((id) => removable.has(id));
}

/** Future autofill runs not yet sent to Garmin: the ones "rebalance" may cancel (the server checks again). */
export function removableAutofillIds(assignments: readonly AutofillAssignment[], today: string, weekStart: string): string[] {
  const days = new Set(weekDates(weekStart));
  return assignments
    .filter((item) => isLiveAssignment(item) && isAutofillOrigin(item) && !isRaceDayAssignment(item))
    .filter((item) => (item.status ?? 'assigned') === 'assigned')
    .filter((item) => item.deliveryStatus === 'not_sent' || item.deliveryStatus === 'failed')
    .filter((item) => {
      const date = dateOf(item.scheduledDate);
      return date >= today && days.has(date);
    })
    .map((item) => item.assignedWorkoutId);
}

// ---- targets (R8) -----------------------------------------------------------------------------------

export function resolveEasyTarget(context: WeekAutofillAthleteContext): { target: AutofillTarget; missingPace: boolean } {
  const easy = context.easyTarget;
  // Autofill runs are volume, not a session: no target unless the coach chose pace or heart rate.
  if ((easy.mode ?? 'none') === 'none') return { target: { mode: 'none' }, missingPace: false };
  const hr: AutofillTarget = { mode: 'hr', hrLow: easy.hrLow, hrHigh: easy.hrHigh };
  if (easy.mode === 'hr') return { target: hr, missingPace: false };
  if (easy.easySlowPaceSeconds && easy.easySlowPaceSeconds > 0) {
    return { target: { mode: 'pace', paceSeconds: Math.round(easy.easySlowPaceSeconds) }, missingPace: false };
  }
  if (easy.vdot == null && easy.maxHr == null) return { target: { mode: 'none' }, missingPace: true };
  return { target: hr, missingPace: false };
}

/** Longest long run the athlete can do in 165 minutes at the easy pace, capped at 32 km. */
/** What the week holds once its suggestions are approved: the planned and done runs, the race days and the suggestions. */
export function approvedWeekKm(result: Pick<AutofillResult, 'plannedQualityKm' | 'plannedAutofillKm' | 'unplannedKm' | 'raceKm' | 'suggestedKm'>): number {
  return Math.round(result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm + result.raceKm + result.suggestedKm);
}

/** The most one easy day holds: the higher of 60% of the week's long run and 20% of the week. */
export function easyDayCapKm(targetKm: number, longKm: number | null | undefined): number {
  return Math.max(MIN_RUN_KM, Math.round(EASY_RUN_CAP_SHARE * targetKm), Math.round(EASY_OF_LONG_SHARE * (longKm ?? 0)));
}

export function longRunCapKm(easySlowPaceSeconds: number | null | undefined): number {
  if (!easySlowPaceSeconds || easySlowPaceSeconds <= 0) return MAX_LONG_KM;
  return Math.min(MAX_LONG_KM, Math.floor((LONG_RUN_MAX_MINUTES * 60) / easySlowPaceSeconds));
}

// ---- helpers ----------------------------------------------------------------------------------------

/** Integer split of `total` by weight; the largest remainders get the extra km (earlier day wins a tie). */
export function splitByWeight(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((acc, weight) => acc + weight, 0);
  if (weights.length === 0 || sum <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((weight) => (total * weight) / sum);
  const floors = raw.map((value) => Math.floor(value + 1e-9));
  let left = total - floors.reduce((acc, value) => acc + value, 0);
  const order = raw
    .map((value, index) => ({ index, remainder: value - Math.floor(value + 1e-9) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const item of order) {
    if (left <= 0) break;
    floors[item.index] += 1;
    left -= 1;
  }
  return floors;
}

export function suggestionId(date: string, kind: AutofillKind, slot: AutofillSlot): string {
  return `sg:${date}:${kind}:${slot}`;
}

function makeSuggestion(date: string, km: number, kind: AutofillKind, slot: AutofillSlot, target: AutofillTarget, locked = false): AutofillSuggestion {
  return { id: suggestionId(date, kind, slot), date, km, kind, slot, target, locked };
}

function eveningKm(km: number): number {
  return Math.min(8, Math.max(6, Math.round(km * 0.4)));
}

export type AutofillInput = {
  athlete: WeekAutofillAthleteContext;
  assignments: readonly AutofillAssignment[];
  weekStart: string;
  today: string;
  locks?: AthleteLocks;
  /** Assignment ids treated as not there (rebalance): their km and days are free again. */
  removableIds?: ReadonlySet<string> | readonly string[];
  /**
   * Days whose suggested run the coach rejected (✕). The day is not free: its km go to the other free days. When
   * they have no room for it, the run comes back on its day, so the week still reaches the target.
   */
  rejectedDates?: readonly string[];
  /** Week proposal: the long run's km (clamped to its cap); default = 26% of the target. */
  longKm?: number;
  /**
   * Week proposal for an athlete with no runs: each run at most these km, and what does not fit stays out
   * (never piled onto the free days).
   */
  runCaps?: { easyKm: number; longKm: number };
  /** Week proposal: the race is the week's key session, so no long run is suggested. */
  noLong?: boolean;
};

/** Every race the week's runs must keep clear of: this week's, and the ones just after it. */
export function raceDatesOf(athlete: WeekAutofillAthleteContext): Set<string> {
  const dates = (athlete.blockedDates ?? []).filter((item) => item.reason === 'race').map((item) => dateOf(item.date));
  const next = athlete.history?.nextRace?.date;
  return new Set([...dates, ...(athlete.history?.raceDatesAhead ?? []).map(dateOf), ...(next ? [dateOf(next)] : [])]);
}

/** A long run stays out of the days before a race and the day after it. */
export function longRunAllowed(date: string, races: ReadonlySet<string>): boolean {
  if (races.has(addDays(date, -1))) return false;
  return !Array.from({ length: LONG_CLEAR_DAYS }, (_, index) => addDays(date, index + 1)).some((day) => races.has(day));
}

/** The long run's day: the athlete's own, else the other weekend day; none when a race is too close to both. */
export function pickLongDate(free: readonly string[], athlete: WeekAutofillAthleteContext): string | null {
  const races = raceDatesOf(athlete);
  const allowed = free.filter((date) => longRunAllowed(date, races));
  const preferred = athlete.longRunDay === 5 ? 5 : 6;
  const other = preferred === 6 ? 5 : 6;
  return allowed.find((date) => dayIndex(date) === preferred) ?? allowed.find((date) => dayIndex(date) === other) ?? null;
}

/** Free days of the week for new runs (R2): not past, not rest, not blocked, nothing live planned. */
export function eligibleDates(input: Pick<AutofillInput, 'athlete' | 'assignments' | 'weekStart' | 'today'> & { ignore?: ReadonlySet<string> }): string[] {
  const { athlete, assignments, weekStart, today, ignore } = input;
  const rest = new Set(athlete.restDaysThisWeek ?? athlete.restDays ?? []);
  const blocked = new Set((athlete.blockedDates ?? []).map((item) => dateOf(item.date)));
  const busy = new Set(
    assignments
      .filter((item) => isLiveAssignment(item) && !ignore?.has(item.assignedWorkoutId))
      .map((item) => dateOf(item.scheduledDate)),
  );
  return weekDates(weekStart).filter((date) => date >= today && !rest.has(dayIndex(date)) && !blocked.has(date) && !busy.has(date));
}

// ---- the engine -------------------------------------------------------------------------------------

export function computeWeekAutofill(input: AutofillInput): AutofillResult {
  const { athlete, assignments, weekStart, today } = input;
  const locks = input.locks ?? EMPTY_LOCKS;
  const ignore = new Set<string>(input.removableIds ? Array.from(input.removableIds) : []);
  const days = new Set(weekDates(weekStart));
  const targetKm = athlete.targetKm != null && athlete.targetKm > 0 ? athlete.targetKm : null;

  const live = assignments.filter((item) => isLiveAssignment(item) && days.has(dateOf(item.scheduledDate)));
  const kept = live.filter((item) => !ignore.has(item.assignedWorkoutId));
  const quality = kept.filter((item) => !isAutofillOrigin(item));
  const plannedQualityKm = quality.reduce((sum, item) => sum + assignmentKm(item), 0);
  const plannedAutofillKm = kept.filter(isAutofillOrigin).reduce((sum, item) => sum + assignmentKm(item), 0);
  const unplannedKm = (athlete.unplannedRuns ?? [])
    .filter((run) => days.has(dateOf(run.date)))
    .reduce((sum, run) => sum + (run.distanceKm || 0), 0);

  const removableIds = removableAutofillIds(assignments, today, weekStart);
  const allPlannedKm = live.reduce((sum, item) => sum + assignmentKm(item), 0) + unplannedKm;
  const hasReplaceable = removableIds.length > 0;
  const unbalanced = targetKm != null && hasReplaceable && Math.abs(allPlannedKm - targetKm) >= BALANCE_TOLERANCE_KM;

  const base: AutofillResult = {
    athleteId: athlete.athleteId,
    status: 'ok',
    targetKm,
    plannedQualityKm: round1(plannedQualityKm),
    qualityCount: live.filter(isQualityAssignment).length,
    qualityDoneCount: live.filter((item) => isQualityAssignment(item) && isRunAssignment(item)).length,
    plannedAutofillKm: round1(plannedAutofillKm),
    unplannedKm: round1(unplannedKm),
    suggestedKm: 0,
    gapKm: 0,
    suggestions: [],
    warnings: [],
    unbalanced,
    removableIds,
    extension: null,
    racePlans: [],
    raceKm: 0,
  };

  // Race days count toward the target (rule 1); a rejected race-day plan still counts the race itself.
  const rejected = new Set(input.rejectedDates ?? []);
  const raceDays = buildRaceDayPlans({
    blockedDates: athlete.blockedDates ?? [],
    assignments: kept,
    unplannedDates: new Set((athlete.unplannedRuns ?? []).map((run) => dateOf(run.date))),
    today,
    edits: locks.races,
  });
  base.racePlans = raceDays.filter((plan) => !rejected.has(plan.date));
  base.raceKm = round1(raceDays.reduce((sum, plan) => sum + raceDayKm(plan, !rejected.has(plan.date)), 0));
  base.unbalanced = targetKm != null && hasReplaceable && Math.abs(allPlannedKm + base.raceKm - targetKm) >= BALANCE_TOLERANCE_KM;

  if (targetKm == null) return { ...base, status: 'no_target' };

  const warnings: AutofillWarning[] = [];
  const warn = (code: AutofillWarningCode) => { if (!warnings.some((item) => item.code === code)) warnings.push({ code }); };
  if (plannedQualityKm > QUALITY_WARN_SHARE * targetKm) warn('quality_over_30');
  if (athlete.previousWeekTargetKm != null && athlete.previousWeekTargetKm > 0 && targetKm > TARGET_JUMP_WARN_RATIO * athlete.previousWeekTargetKm) warn('target_jump');

  const eligible = eligibleDates({ athlete, assignments, weekStart, today, ignore });
  const eligibleSet = new Set(eligible);
  const skip = new Set(locks.skipDates);

  // Locked suggestions that are still valid (a free day, no duplicate slot) stay as the coach left them (R10).
  // One the coach dropped on a day stays on it even when the day holds a run (pinned).
  const seenSlots = new Set<string>();
  const locked = locks.runs
    .filter((run) => (eligibleSet.has(run.date) || (run.pinned && days.has(run.date) && run.date >= today)) && run.km > 0 && !rejected.has(run.date))
    .filter((run) => {
      const key = `${run.date}:${run.slot}`;
      if (seenSlots.has(key)) return false;
      seenSlots.add(key);
      return true;
    })
    .map((run) => ({ ...run, locked: true }));
  const lockedKm = locked.reduce((sum, run) => sum + run.km, 0);

  const gap = round1(targetKm - sumKm(kept) - unplannedKm - lockedKm - base.raceKm);
  base.gapKm = Math.max(0, gap);

  const { target, missingPace } = resolveEasyTarget(athlete);
  const lockedDates = new Set(locked.map((run) => run.date));
  // A day the coach cancelled a run on (✕, or deleted in the editor) is not free: its km go to the other days.
  const cancelled = new Set([...skip, ...rejected]);
  const freeDates = eligible.filter((date) => !lockedDates.has(date) && !cancelled.has(date));
  const cancelledFree = eligible.filter((date) => !lockedDates.has(date) && cancelled.has(date));

  const generated: AutofillSuggestion[] = [];
  let droppedKm = 0;
  if (gap >= MIN_RUN_KM) {
    const base = {
      gap,
      targetKm,
      athlete,
      target,
      qualityDates: new Set(quality.map((item) => dateOf(item.scheduledDate))),
      longDates: new Set([
        ...kept.filter(isLongAssignment).map((item) => dateOf(item.scheduledDate)),
        ...locked.filter((run) => run.kind === 'long').map((run) => run.date),
      ]),
      longPresent: input.noLong || kept.some(isLongAssignment) || locked.some((run) => run.kind === 'long'),
      longKm: input.noLong ? undefined : input.longKm,
      presentLongKm: Math.max(0, ...kept.filter(isLongAssignment).map(assignmentKm), ...locked.filter((run) => run.kind === 'long').map((run) => run.km)),
      runCaps: input.runCaps,
      today,
      weekStart,
      athleteRest: new Set(athlete.restDaysThisWeek ?? athlete.restDays ?? []),
      blocked: new Set((athlete.blockedDates ?? []).map((item) => dateOf(item.date))),
    };
    const firstWarnings: AutofillWarningCode[] = [];
    const firstDrops: number[] = [];
    const first = generate({ ...base, freeDates, warn: (code) => firstWarnings.push(code), drop: (km) => firstDrops.push(km) });
    // The week must reach its target: when the other days cannot take the cancelled run's km (no room, or no
    // other day at all), the run comes back on its cancelled day.
    const placed = first.reduce((sum, item) => sum + item.km, 0);
    const short = placed < Math.round(gap) - BALANCE_TOLERANCE_KM || firstWarnings.includes('cannot_place');
    if (short && cancelledFree.length > 0) {
      generated.push(...generate({ ...base, freeDates: [...freeDates, ...cancelledFree].sort(), warn, drop: (km) => { droppedKm += km; } }));
    } else {
      droppedKm = firstDrops.reduce((sum, km) => sum + km, 0);
      firstWarnings.forEach(warn);
      generated.push(...first);
    }
  }

  const suggestions = [...locked, ...generated].sort(
    (a, b) => a.date.localeCompare(b.date) || slotOrder(a.slot) - slotOrder(b.slot),
  );
  if (suggestions.length > 0 && missingPace && suggestions.some((item) => item.target.mode === 'none')) warn('missing_pace');

  let status: AutofillStatus = 'ok';
  if (suggestions.length === 0) status = gap >= MIN_RUN_KM ? 'no_room' : 'no_gap';
  if (status === 'no_room') warn('cannot_place');

  const extension = suggestions.length === 0 && gap > 0 && gap < MIN_RUN_KM
    ? pickExtension({ candidates: kept.filter((item) => isAutofillOrigin(item) && !isRaceDayAssignment(item)), addKm: Math.round(gap), targetKm, today, athlete })
    : null;

  return {
    ...base,
    // The extension closes the gap itself, so the week is not offered a rebalance on top of it.
    unbalanced: extension ? false : base.unbalanced,
    extension,
    status,
    suggestions,
    suggestedKm: suggestions.reduce((sum, item) => sum + item.km, 0),
    warnings,
    ...(droppedKm > 0 ? { droppedKm: Math.round(droppedKm) } : {}),
  };
}

function isSentAssignment(assignment: AutofillAssignment): boolean {
  return assignment.deliveryStatus !== 'not_sent' && assignment.deliveryStatus !== 'failed' && assignment.deliveryStatus != null;
}

/**
 * The run to lengthen: a future easy autofill run that stays under the 20% cap (one not on the watch yet first,
 * then the shortest), else the long run while it stays under its cap. Completed runs are never touched.
 */
function pickExtension(input: {
  candidates: readonly AutofillAssignment[];
  addKm: number;
  targetKm: number;
  today: string;
  athlete: WeekAutofillAthleteContext;
}): AutofillExtension | null {
  const { candidates, addKm, targetKm, today, athlete } = input;
  if (addKm < 1) return null;
  const open = candidates
    .filter((item) => (item.status ?? 'assigned') === 'assigned' && item.deliveryStatus !== 'completed')
    .filter((item) => dateOf(item.scheduledDate) >= today && assignmentKm(item) > 0)
    .map((item) => ({ item, km: Math.round(assignmentKm(item)), long: isLongAssignment(item), sent: isSentAssignment(item) }));
  const easyCap = Math.max(MIN_RUN_KM, Math.round(EASY_RUN_CAP_SHARE * targetKm));
  const easy = open
    .filter((entry) => !entry.long && entry.km + addKm <= easyCap)
    .sort((a, b) => Number(a.sent) - Number(b.sent) || a.km - b.km || dateOf(a.item.scheduledDate).localeCompare(dateOf(b.item.scheduledDate)));
  const longCap = longRunCapKm(athlete.easyTarget.easySlowPaceSeconds);
  const long = open.filter((entry) => entry.long && entry.km + addKm <= longCap);
  const chosen = easy[0] ?? long[0];
  if (!chosen) return null;
  return {
    assignmentId: chosen.item.assignedWorkoutId,
    date: dateOf(chosen.item.scheduledDate),
    kind: chosen.long ? 'long' : 'easy',
    fromKm: chosen.km,
    toKm: chosen.km + addKm,
    sent: chosen.sent,
  };
}

function slotOrder(slot: AutofillSlot): number {
  return slot === 'evening' ? 1 : 0;
}

function sumKm(items: readonly AutofillAssignment[]): number {
  return items.reduce((sum, item) => sum + assignmentKm(item), 0);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

type GenerateInput = {
  gap: number;
  targetKm: number;
  freeDates: string[];
  athlete: WeekAutofillAthleteContext;
  target: AutofillTarget;
  qualityDates: Set<string>;
  longDates: Set<string>;
  longPresent: boolean;
  today: string;
  weekStart: string;
  warn: (code: AutofillWarningCode) => void;
  athleteRest: Set<number>;
  blocked: Set<string>;
  longKm?: number;
  runCaps?: { easyKm: number; longKm: number };
  /** Km of a long run the week already holds (assigned or locked): the easy cap reads it. */
  presentLongKm?: number;
  /** Called with the km that fit nowhere within the caps. */
  drop?: (km: number) => void;
};

function generate(input: GenerateInput): AutofillSuggestion[] {
  const { targetKm, freeDates, athlete, target, qualityDates, warn } = input;
  const total = Math.round(input.gap);
  if (total < MIN_RUN_KM) return [];
  const doubles = targetKm >= DOUBLES_MIN_TARGET_KM && !input.runCaps;
  const out: AutofillSuggestion[] = [];

  // R3: one long run, when the week has none.
  let remaining = total;
  let days = [...freeDates];
  let longDate: string | null = null;
  let longKm = 0;
  const longCap = Math.min(longRunCapKm(athlete.easyTarget.easySlowPaceSeconds), input.runCaps?.longKm ?? Infinity);
  if (!input.longPresent) {
    longDate = pickLongDate(days, athlete);
    if (longDate) {
      const wanted = Math.max(MIN_RUN_KM, Math.min(longCap, Math.round(input.longKm ?? LONG_RUN_SHARE * targetKm)));
      longKm = Math.min(wanted, remaining);
      if (longKm < MIN_RUN_KM) {
        // Too little left for a long run: no long run, the rest is handled below.
        longDate = null;
        longKm = 0;
      } else {
        remaining -= longKm;
        if (remaining > 0 && remaining < MIN_RUN_KM) {
          const room = longCap - longKm;
          const add = Math.min(room, remaining);
          longKm += add;
          remaining -= add;
        }
        days = days.filter((date) => date !== longDate);
      }
    }
  }

  const capKm = Math.min(easyDayCapKm(targetKm, longKm || input.presentLongKm || input.longKm), input.runCaps?.easyKm ?? Infinity);

  // The days a long run (existing or suggested) makes lighter.
  const hardDates = new Set<string>([...qualityDates, ...input.longDates]);
  if (longDate) hardDates.add(longDate);
  const races = raceDatesOf(athlete);
  const weightOf = (date: string) => (races.has(addDays(date, 1)) || races.has(addDays(date, -1))
    ? NEXT_TO_RACE_WEIGHT
    : hardDates.has(addDays(date, -1)) ? AFTER_HARD_WEIGHT : 1);
  const canDouble = (date: string) => doubles && !qualityDates.has(addDays(date, 1));

  const placed = new Map<string, number>(); // date -> km
  let leftover = 0;
  if (remaining > 0 && days.length > 0) {
    let pool = [...days];
    // R6: no run under 5 km: drop the lightest day and spread again.
    for (;;) {
      const result = distribute(remaining, pool, weightOf, (date) => (canDouble(date) ? capKm + 8 : capKm));
      const tooSmall = pool.filter((date) => (result.km.get(date) ?? 0) < MIN_RUN_KM);
      if (tooSmall.length === 0 || pool.length === 1) {
        result.km.forEach((km, date) => { if (km > 0) placed.set(date, km); });
        leftover = result.leftover;
        break;
      }
      const lightest = [...pool].sort((a, b) => weightOf(a) - weightOf(b) || (result.km.get(a) ?? 0) - (result.km.get(b) ?? 0) || b.localeCompare(a))[0];
      pool = pool.filter((date) => date !== lightest);
    }
    remaining = 0;
  } else {
    leftover = remaining;
  }

  // R7 fallback: still not enough room -> a short evening run on a quality day (never the day before another).
  const extraEvenings: AutofillSuggestion[] = [];
  if (leftover > 0 && doubles) {
    const candidates = Array.from(qualityDates)
      .filter((date) => date >= input.today && !input.athleteRest.has(dayIndex(date)) && !input.blocked.has(date))
      .filter((date) => !qualityDates.has(addDays(date, 1)))
      .filter((date) => date >= input.weekStart && date <= addDays(input.weekStart, 6))
      .sort();
    for (const date of candidates) {
      if (leftover < 6) break;
      const km = Math.min(8, leftover);
      extraEvenings.push(makeSuggestion(date, km, 'easy', 'evening', target));
      leftover -= km;
    }
  }

  // Whatever is still left goes to the long run up to its cap, unless the week says how long the long run is.
  if (leftover > 0 && longDate && longKm < longCap && input.longKm == null) {
    const add = Math.min(longCap - longKm, leftover);
    longKm += add;
    leftover -= add;
  }
  // What the free days cannot take within the caps stays out of the week: a day is never stretched past its cap.
  if (leftover > 0) {
    if (!input.runCaps) warn('cannot_place');
    input.drop?.(leftover);
    leftover = 0;
  }

  if (longDate && longKm > 0) out.push(makeSuggestion(longDate, longKm, 'long', 'single', target));
  Array.from(placed.entries()).forEach(([date, km]) => {
    if (doubles && canDouble(date) && (km >= 14 || km > capKm)) {
      const evening = eveningKm(km);
      out.push(makeSuggestion(date, km - evening, 'easy', 'morning', target));
      out.push(makeSuggestion(date, evening, 'easy', 'evening', target));
    } else {
      out.push(makeSuggestion(date, km, 'easy', 'single', target));
    }
  });
  out.push(...extraEvenings);
  return out;
}

/** R5 with the caps of R6: split by weight, clamp to each day's cap, spread what the clamp frees. */
function distribute(
  total: number,
  dates: readonly string[],
  weightOf: (date: string) => number,
  capOf: (date: string) => number,
): { km: Map<string, number>; leftover: number } {
  const km = new Map<string, number>(dates.map((date) => [date, 0]));
  let open = [...dates];
  let rest = total;
  while (open.length > 0 && rest > 0) {
    const shares = splitByWeight(rest, open.map(weightOf));
    const capped = open.filter((date, index) => (km.get(date) ?? 0) + shares[index] > capOf(date));
    if (capped.length === 0) {
      open.forEach((date, index) => km.set(date, (km.get(date) ?? 0) + shares[index]));
      rest = 0;
      break;
    }
    capped.forEach((date) => {
      rest -= capOf(date) - (km.get(date) ?? 0);
      km.set(date, capOf(date));
    });
    open = open.filter((date) => !capped.includes(date));
  }
  return { km, leftover: Math.max(0, rest) };
}

// ---- editing a suggestion (R10) ---------------------------------------------------------------------

export type SuggestionEdit = {
  /** Day of the suggestions being edited (all runs of that athlete on that day). */
  fromDate: string;
  toDate: string;
  kind: AutofillKind;
  split: 'single' | 'double';
  km: number;
  /** Evening km when split is "double" (km is then the morning run). */
  eveningKm: number;
  target: AutofillTarget;
};

/**
 * Only the easy run the coach changes now stays as he left it: an easy run changed earlier (edited or dragged)
 * goes back to the pool and rebalances with the others, so the week still meets its target. A long run and a run
 * built in the workout builder keep their lock. 2026-12-05: easy runs edited one after another all stayed locked
 * and nothing balanced the week.
 */
function releaseEasyLocks(runs: readonly AutofillSuggestion[]): AutofillSuggestion[] {
  return runs.filter((run) => run.kind !== 'easy' || Boolean(run.custom));
}

/** The locked runs a popover edit produces for the day; they replace any earlier lock on both days. */
export function applySuggestionEdit(locks: AthleteLocks, edit: SuggestionEdit): AthleteLocks {
  const keep = releaseEasyLocks(locks.runs).filter((run) => run.date !== edit.fromDate && run.date !== edit.toDate);
  const km = Math.max(1, Math.round(edit.km));
  const runs: AutofillSuggestion[] = edit.split === 'double' && edit.kind === 'easy'
    ? [
      makeSuggestion(edit.toDate, km, 'easy', 'morning', edit.target, true),
      makeSuggestion(edit.toDate, Math.max(1, Math.round(edit.eveningKm)), 'easy', 'evening', edit.target, true),
    ]
    : [makeSuggestion(edit.toDate, km, edit.kind, 'single', edit.target, true)];
  return {
    ...locks,
    runs: [...keep, ...runs],
    skipDates: locks.skipDates.filter((date) => date !== edit.toDate),
  };
}

/** Deleting a suggestion: the day stays empty and nothing is suggested there again. */
export function removeSuggestionDay(locks: AthleteLocks, date: string): AthleteLocks {
  return {
    ...locks,
    runs: locks.runs.filter((run) => run.date !== date),
    skipDates: locks.skipDates.includes(date) ? locks.skipDates : [...locks.skipDates, date],
  };
}

/** A suggestion placed again on `date` in `slot`, locked and pinned; a long run edited in the builder keeps its workout. */
function placeRun(item: AutofillSuggestion, date: string, slot: AutofillSlot, km = item.km, kind: AutofillKind = item.kind): AutofillSuggestion {
  const run = { ...makeSuggestion(date, km, kind, slot, item.target, true), pinned: true };
  return item.custom && km === item.km && kind === item.kind
    ? { ...run, custom: item.custom, templateId: item.templateId, code: item.code, name: item.name, workoutType: item.workoutType, why: item.why }
    : run;
}

/** Two or more runs of one day: morning and evening; a third and more join the evening run (the km add up). */
function slotRuns(runs: readonly AutofillSuggestion[], date: string): AutofillSuggestion[] {
  if (runs.length === 1) return [placeRun(runs[0], date, 'single')];
  const [first, ...rest] = runs;
  const evening = rest.length === 1
    ? placeRun(rest[0], date, 'evening')
    : placeRun(rest[0], date, 'evening', rest.reduce((sum, item) => sum + item.km, 0), rest.some((item) => item.kind === 'long') ? 'long' : 'easy');
  return [placeRun(first, date, 'morning'), evening];
}

/**
 * Moves a whole day of suggestions (drag): the runs keep their km and target, become locked, and stay on the new day
 * whatever it holds (owner 2026-11-28 and 2026-12-05: a drop on a day with a run adds, never refuses). The day's
 * suggestions stay beside them. `intoId`: dropped right on another easy or long suggestion, the two become one run,
 * their km added up.
 */
export function moveSuggestionDay(
  locks: AthleteLocks,
  shown: readonly AutofillSuggestion[],
  fromDate: string,
  toDate: string,
  intoId?: string | null,
): AthleteLocks {
  const moving = shown.filter((item) => item.date === fromDate && item.kind !== 'quality');
  if (moving.length === 0 || fromDate === toDate) return locks;
  const keep = releaseEasyLocks(locks.runs).filter((run) => run.date !== fromDate && run.date !== toDate);
  const staying = shown.filter((item) => item.date === toDate && item.kind !== 'quality');
  const into = intoId ? staying.find((item) => item.id === intoId) : undefined;
  let placed: AutofillSuggestion[];
  if (into) {
    const km = into.km + moving.reduce((sum, item) => sum + item.km, 0);
    const kind: AutofillKind = into.kind === 'long' || moving.some((item) => item.kind === 'long') ? 'long' : 'easy';
    const others = staying.filter((item) => item !== into);
    placed = others.length === 0
      ? [placeRun(into, toDate, 'single', km, kind)]
      : slotRuns([{ ...into, km, kind, custom: undefined }, ...others], toDate);
  } else {
    placed = slotRuns([...staying, ...moving], toDate);
  }
  return {
    ...locks,
    runs: [...keep, ...placed],
    skipDates: locks.skipDates.filter((date) => date !== toDate).concat(locks.skipDates.includes(fromDate) ? [] : [fromDate]),
  };
}

// ---- naming and the apply payload -------------------------------------------------------------------

/**
 * The name is the code, as in the library: "EASY·8K", "LONG·26K". No Hebrew name and no second tag beside it
 * (owner 2026-12-02: "ריצה קלה 12 ק"מ" + "EAS · 12K" beside a library "EASY·8K" on the same week). The slot is not
 * in the name: a morning and an evening run of the same km read alike, their order on the day tells them apart.
 */
export function describeRunName(kind: AutofillKind, _slot: AutofillSlot, km: number): string {
  return describeRunCode(kind, km);
}

/** The library's code for a plain easy or long run: "EASY·8K", "LONG·26K". */
export function describeRunCode(kind: AutofillKind, km: number): string {
  return `${kind === 'long' ? 'LONG' : 'EASY'}·${Math.round(km)}K`;
}

/**
 * An easy or long run suggested by kilometres, as the workout builder opens it: one run step of its km with the
 * target's note, the very step the server writes for it on approve.
 */
export function plainRunSteps(item: AutofillSuggestion): WorkoutStep[] {
  const target = item.target;
  const note = target.mode === 'pace' ? formatTargetLine(target) : target.mode === 'hr' ? `hr ${target.hrLow}-${target.hrHigh} bpm` : 'easy';
  return [{
    stepKey: `${item.id}:run`,
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'distance',
    durationValue: Math.max(1, Math.round(item.km)),
    durationUnit: 'km',
    plannedNotes: note,
    repeatCount: null,
    children: [],
  }];
}

export function toApplyRun(item: AutofillSuggestion): WeekAutofillApplyRun {
  const run: WeekAutofillApplyRun = {
    date: item.date,
    distanceKm: Math.round(item.km),
    kind: item.kind,
    slot: item.slot,
    name: describeRunName(item.kind, item.slot, item.km),
    code: describeRunCode(item.kind, item.km),
    target: item.target,
    // Dropped by the coach on a day: approved even beside an approved run there.
    ...(item.pinned ? { addToDay: true } : {}),
  };
  // The coach's version from the builder goes out as it is, with one push (not an update after the apply).
  const custom = item.custom;
  // A plain run carries the builder's description of its one step ("… 8 ק"מ בדופק 125-130 bpm"), like any other.
  if (!custom || custom.steps.length === 0) return { ...run, description: describeSteps(item.kind, plainRunSteps(item)) };
  return {
    ...run,
    name: custom.name || custom.code || run.name,
    code: custom.code || run.code,
    steps: custom.steps,
    description: describeSteps(item.kind, custom.steps),
    ...(custom.notes !== undefined ? { notes: custom.notes } : {}),
  };
}

export function formatTargetLine(target: AutofillTarget): string {
  if (target.mode === 'pace') {
    const minutes = Math.floor(target.paceSeconds / 60);
    const seconds = Math.round(target.paceSeconds % 60);
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }
  if (target.mode === 'hr') return `${target.hrLow}-${target.hrHigh}`;
  return '';
}

/** "5:35" -> 335; null when the text is not a pace. */
export function parsePaceInput(text: string): number | null {
  const match = /^\s*(\d{1,2}):([0-5]\d)\s*$/.exec(text);
  if (!match) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  return seconds >= 150 && seconds <= 900 ? seconds : null;
}

export function formatPaceInput(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return '';
  return formatTargetLine({ mode: 'pace', paceSeconds: seconds });
}

/** The run's name and code with the new distance ("ריצה קלה 8 ק"מ · בוקר" → 10); a renamed run keeps its name. */
export function extendedRunName(name: string, fromKm: number, toKm: number): string {
  let done = false;
  return name.replace(/(?<![\d.])\d+(?![\d.])/g, (match) => {
    if (done || match !== String(fromKm)) return match;
    done = true;
    return String(toKm);
  });
}

/** Content edit for the extension: the same single distance step, longer. The server re-sends it to the watch. */
export function extensionContentPayload<T extends { name: string; code: string; steps: WorkoutStep[]; description?: string; workoutType?: string }>(base: T, extension: AutofillExtension): T {
  let changed = false;
  const steps = base.steps.map((step) => {
    if (changed || step.durationKind !== 'distance' || (step.children?.length ?? 0) > 0) return step;
    changed = true;
    const meters = step.durationUnit === 'm';
    return { ...step, durationValue: meters ? extension.toKm * 1000 : extension.toKm };
  });
  return {
    ...base,
    name: extendedRunName(base.name, extension.fromKm, extension.toKm),
    code: describeRunCode(extension.kind, extension.toKm),
    steps,
    // A run that had a description gets one for its new length (never the shorter run's text).
    ...(base.description ? { description: describeSteps(base.workoutType ?? extension.kind, steps) } : {}),
  };
}

import { addDays, isAutofillOrigin, isLiveAssignment, isLongAssignment, QUALITY_WARN_SHARE, TARGET_JUMP_WARN_RATIO, type AutofillAssignment } from './week-autofill.ts';

// E4: while a Library workout is dragged over an athlete's day, the board warns about the load it creates:
// a hard day next to a hard day, a week that jumps more than 10% over last week, and one run over 30% of the week.
// The thresholds are the ones week autofill already warns with.

export type LoadWarningCode = 'hard_next_to_hard' | 'week_jump' | 'run_over_share';

/** The workout types that load the legs: two of them on consecutive days is a warning. */
const HARD_TYPES = new Set([
  'long', 'marathon_pace', 'half_marathon', 'tempo', 'threshold', 'intervals', 'repetitions', 'fartlek', 'progression', 'hills', 'test', 'race',
]);

export function isHardType(workoutType: string | null | undefined): boolean {
  return HARD_TYPES.has((workoutType ?? '').toLowerCase());
}

function isHardAssignment(assignment: AutofillAssignment): boolean {
  return isLiveAssignment(assignment) && !isAutofillOrigin(assignment) && (isLongAssignment(assignment) || isHardType(assignment.workoutType));
}

export type DropLoadInput = {
  date: string;
  /** The dragged workout's type and its distance (m) for this athlete, when it is known. */
  workoutType: string | null | undefined;
  meters: number | null;
  /** The athlete's assignments (any week; only the days next to `date` matter). */
  assignments: ReadonlyArray<AutofillAssignment & { athleteId?: string }>;
  /** The athlete's planned week with the workout added, and last week's target. */
  afterKm: number | null;
  previousWeekKm: number | null;
};

export function dropLoadWarnings(input: DropLoadInput): LoadWarningCode[] {
  const warnings: LoadWarningCode[] = [];
  // No day yet (targets picked as athletes only): there are no neighbouring days to check.
  if (input.date && isHardType(input.workoutType)) {
    const neighbours = new Set([addDays(input.date, -1), addDays(input.date, 1)]);
    if (input.assignments.some((item) => neighbours.has(item.scheduledDate.slice(0, 10)) && isHardAssignment(item))) warnings.push('hard_next_to_hard');
  }
  if (input.afterKm != null && input.previousWeekKm != null && input.previousWeekKm > 0 && input.afterKm > TARGET_JUMP_WARN_RATIO * input.previousWeekKm) {
    warnings.push('week_jump');
  }
  // A small week (under 10 km) makes any run a large share: no warning there.
  if (input.meters != null && input.afterKm != null && input.afterKm >= 10 && input.meters / 1000 > QUALITY_WARN_SHARE * input.afterKm) {
    warnings.push('run_over_share');
  }
  return warnings;
}

export const LOAD_WARNING_LABELS: Record<LoadWarningCode, string> = {
  hard_next_to_hard: 'A hard day next to a hard day',
  week_jump: 'More than 10% over last week',
  run_over_share: 'One run over 30% of the week',
};

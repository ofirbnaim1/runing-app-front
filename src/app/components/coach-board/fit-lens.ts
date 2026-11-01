import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { tk } from '../../i18n/i18n.ts';
import { estimateLeaf, estimateWorkoutForAthlete, feelWordOf, valueRange, type AthletePaceContext, type FeelWord } from './athlete-estimate.ts';
import { weekEffect, type WeekEffect } from './library-focus.ts';
import { dropLoadWarnings, type DropLoadInput, type LoadWarningCode } from './load-warnings.ts';
import { recipeRows, type RecipePart } from './workout-recipe.ts';

// Board studio, stage 3: the fit lens under the board. One row per target athlete, one column per segment of
// the workout: the pace that athlete runs it at, with the time (a distance segment) or the distance (a time
// segment). Then the whole workout, the week before → after against the weekly target, and the warnings.

export type LensColumn = {
  key: string;
  part: RecipePart;
  /** "1.50 km", "1:30"; '' for a segment that ends on the lap button. */
  segment: string;
  repeats: number;
  main: boolean;
  step: WorkoutStep;
};

export type LensCell = {
  pace: number | null;
  /** A segment run by feel: its word is shown in place of the pace (the pace only estimates its length). */
  feel: FeelWord | null;
  seconds: number | null;
  meters: number | null;
  /** A distance segment shows its time, a time segment its distance. */
  show: 'time' | 'distance' | 'none';
};

export type LensWarningCode = LoadWarningCode | 'over_target' | 'unavailable';

export const LENS_WARNING_LABELS: Readonly<Record<LensWarningCode, string>> = {
  hard_next_to_hard: tk('A hard day next to a hard day'),
  week_jump: tk('More than 10% over last week'),
  run_over_share: tk('One run over 30% of the week'),
  over_target: tk('More than 10% over the weekly target'),
  unavailable: tk('Not available'),
};

export type LensRow = {
  athleteId: string;
  name: string;
  /** skipped: the day already has a workout (group assignment skips it); noPaces: no VDOT, shown by time. */
  status: 'ok' | 'skipped' | 'noPaces';
  cells: LensCell[];
  meters: number | null;
  seconds: number | null;
  week: WeekEffect | null;
  warnings: LensWarningCode[];
};

export type LensAthlete = { athleteId: string; name: string; pace?: AthletePaceContext };

export type LensWeek = { targetKm: number | null; plannedQualityKm: number; plannedAutofillKm: number; unplannedKm: number };

export type LensRowInput = {
  athlete: LensAthlete;
  steps: ReadonlyArray<WorkoutStep>;
  workoutType: string | null | undefined;
  date: string;
  skipped: boolean;
  unavailable: boolean;
  assignments: DropLoadInput['assignments'];
  week: LensWeek | null | undefined;
  previousWeekKm: number | null;
  /** A workout already on the board is already in the week: the week is shown as is. */
  alreadyInWeek?: boolean;
};

const OVER_TARGET_RATIO = 1.1;

export function lensColumns(steps: ReadonlyArray<WorkoutStep> | null | undefined): LensColumn[] {
  return recipeRows(steps).map(({ key, part, segment, repeats, main, step }) => ({ key, part, segment, repeats, main, step }));
}

function hasPaces(pace: AthletePaceContext | undefined): pace is AthletePaceContext {
  return Boolean(pace && (pace.anchors || (pace.thresholdPaceSeconds ?? 0) > 0));
}

function cellFor(step: WorkoutStep, pace: AthletePaceContext): LensCell {
  const estimate = estimateLeaf(step, pace);
  const kind = (step.durationKind || '').toLowerCase();
  const show = kind === 'distance' ? 'time' : kind === 'time' ? 'distance' : 'none';
  return { pace: estimate.pace, feel: feelWordOf(step.plannedNotes), seconds: estimate.seconds, meters: estimate.meters, show };
}

function weekWith(week: LensWeek, addMeters: number): WeekEffect | null {
  if (addMeters > 0) return weekEffect(week, addMeters);
  const before = weekEffect(week, 1);
  return before ? { ...before, afterKm: before.beforeKm } : null;
}

export function lensRow(input: LensRowInput): LensRow {
  const { athlete, steps } = input;
  const paced = hasPaces(athlete.pace);
  const context: AthletePaceContext = athlete.pace ?? { anchors: null };
  const cells = lensColumns(steps).map((column) => cellFor(column.step, context));
  const estimate = estimateWorkoutForAthlete(steps, context);
  const meters = estimate.status === 'complete' ? estimate.meters : null;
  // A workout already in the week (or of unknown length) leaves the week as it is: after = before.
  const shownWeek = input.week ? weekWith(input.week, input.alreadyInWeek ? 0 : meters ?? 0) : null;
  const warnings: LensWarningCode[] = [];
  if (input.unavailable) warnings.push('unavailable');
  if (!input.skipped) {
    warnings.push(...dropLoadWarnings({
      date: input.date,
      workoutType: input.workoutType,
      meters,
      assignments: input.assignments,
      afterKm: shownWeek?.afterKm ?? null,
      previousWeekKm: input.previousWeekKm,
    }));
    if (shownWeek?.targetKm != null && shownWeek.targetKm > 0 && shownWeek.afterKm > shownWeek.targetKm * OVER_TARGET_RATIO) warnings.push('over_target');
  }
  return {
    athleteId: athlete.athleteId,
    name: athlete.name,
    status: input.skipped ? 'skipped' : paced ? 'ok' : 'noPaces',
    cells,
    meters,
    seconds: estimate.status === 'unavailable' ? null : estimate.seconds,
    week: shownWeek,
    warnings,
  };
}

export type LensFooter = {
  paces: Array<{ low: number; high: number } | null>;
  meters: { low: number; high: number } | null;
  seconds: { low: number; high: number } | null;
};

/** The range of every column over the athletes that are scheduled (skipped rows left out). */
export function lensFooter(rows: ReadonlyArray<LensRow>, columnCount: number): LensFooter {
  const counted = rows.filter((row) => row.status !== 'skipped');
  return {
    paces: Array.from({ length: columnCount }, (_, index) => valueRange(counted.map((row) => row.cells[index]?.pace))),
    meters: valueRange(counted.map((row) => row.meters)),
    seconds: valueRange(counted.map((row) => row.seconds)),
  };
}

export type LensGroup = { id: string; label: string; rows: LensRow[] };
export type LensGroupInput = { groupId: string; name: string; memberAthleteIds?: ReadonlyArray<string> };

/** Rows grouped by training group, in the groups' order; athletes in no group come last, under `otherLabel`. */
export function groupLensRows(rows: ReadonlyArray<LensRow>, groups: ReadonlyArray<LensGroupInput>, otherLabel: string): LensGroup[] {
  const used = new Set<string>();
  const result: LensGroup[] = [];
  groups.forEach((group) => {
    const members = new Set(group.memberAthleteIds ?? []);
    const inGroup = rows.filter((row) => members.has(row.athleteId) && !used.has(row.athleteId));
    if (inGroup.length === 0) return;
    inGroup.forEach((row) => used.add(row.athleteId));
    result.push({ id: group.groupId, label: group.name, rows: inGroup });
  });
  const rest = rows.filter((row) => !used.has(row.athleteId));
  if (rest.length > 0) result.push({ id: '', label: result.length > 0 ? otherLabel : '', rows: rest });
  return result;
}

export type LensSize = 'collapsed' | 'normal' | 'tall' | 'window';
export const LENS_SIZE_KEY = 'rc.board.lens.size.v1';
export const LENS_HEIGHT_KEY = 'rc.board.lens.height.v1';
const SIZES: ReadonlyArray<LensSize> = ['collapsed', 'normal', 'tall', 'window'];

export function readLensSize(storage: Pick<Storage, 'getItem'> | null | undefined): LensSize {
  try {
    const value = storage?.getItem(LENS_SIZE_KEY) as LensSize | null;
    return value && SIZES.includes(value) ? value : 'normal';
  } catch {
    return 'normal';
  }
}

/** The lens height while dragged by its grip: at least a header and two rows, at most most of the screen. */
export function clampLensHeight(height: number, viewport: number): number {
  return Math.round(Math.max(140, Math.min(height, viewport * 0.85)));
}

// Planned-vs-actual overlay for the stream chart: aligns planned steps to the run by lap boundaries.
// No React and no DOM, so they run under `node --test`.
import type { WorkoutLapDto, WorkoutStepGroupDto, WorkoutStreamPointDto } from '../api/contracts.ts';
import { normalizeWorkoutStepType } from './workoutDetailsPresentation.ts';
import { lapBoundaries, timeAtDistance } from './streamAnalysis.ts';
import type { PaceChartInput } from './workoutCompliance.ts';

export type PlanStepKind = 'work' | 'recovery' | 'warmup' | 'cooldown';

export interface PlanStepSpan {
  key: string;
  stepIndex: number;
  kind: PlanStepKind;
  /** Short chart label: "R1", "WU", "CD" (empty for recovery). */
  label: string;
  /** Planned pace range in s/km, null without a pace target. */
  fastest: number | null;
  slowest: number | null;
  startMeters: number;
  endMeters: number;
}

export interface PlanBand extends PlanStepSpan {
  /** Position on the chart x axis (km, or minutes in time mode). */
  startX: number;
  endX: number;
}

const KIND: Record<string, PlanStepKind> = { Run: 'work', Recovery: 'recovery', Rest: 'recovery', Warmup: 'warmup', Cooldown: 'cooldown' };

/**
 * Planned steps placed on the run: each step group spans the cumulative distance of its recorded laps.
 * Steps without recorded laps (not run, or unreliable mapping) are left out.
 */
export function buildPlanSpans(
  laps: ReadonlyArray<Pick<WorkoutLapDto, 'lapIndex' | 'distanceKm' | 'workoutStepIndex'>>,
  groups: ReadonlyArray<WorkoutStepGroupDto>,
  chartInputs: ReadonlyArray<Pick<PaceChartInput, 'key' | 'label' | 'plannedFastest' | 'plannedSlowest'>>,
): PlanStepSpan[] {
  const boundaries = new Map(lapBoundaries(laps).map((entry) => [entry.lapIndex, entry]));
  const inputs = new Map(chartInputs.map((input) => [input.key, input]));
  const spans: PlanStepSpan[] = [];
  for (const group of groups) {
    if (group.hasReliableMapping === false) continue;
    const lapIndexes = group.actualLaps?.length
      ? group.actualLaps.map((lap) => lap.lapIndex)
      : laps.filter((lap) => lap.workoutStepIndex === group.stepIndex).map((lap) => lap.lapIndex);
    let start = Infinity;
    let end = -Infinity;
    for (const index of lapIndexes) {
      const boundary = boundaries.get(index);
      if (!boundary || boundary.endMeters <= boundary.startMeters) continue;
      start = Math.min(start, boundary.startMeters);
      end = Math.max(end, boundary.endMeters);
    }
    if (!(end > start)) continue;
    const key = `step-${group.stepIndex}`;
    const input = inputs.get(key);
    const kind = KIND[normalizeWorkoutStepType(group.intensity)] ?? 'work';
    spans.push({
      key,
      stepIndex: group.stepIndex,
      kind,
      label: input?.label ?? '',
      fastest: input?.plannedFastest ?? null,
      slowest: input?.plannedSlowest ?? null,
      startMeters: start,
      endMeters: end,
    });
  }
  return spans.sort((a, b) => a.startMeters - b.startMeters);
}

/** Spans on the chart x axis: km in distance mode; minutes in time mode (via the stream's own distance->time). */
export function placePlanBands(spans: ReadonlyArray<PlanStepSpan>, mode: 'distance' | 'time', points: ReadonlyArray<WorkoutStreamPointDto>): PlanBand[] {
  const bands: PlanBand[] = [];
  for (const span of spans) {
    if (mode === 'distance') {
      bands.push({ ...span, startX: span.startMeters / 1000, endX: span.endMeters / 1000 });
      continue;
    }
    const startSeconds = timeAtDistance(points, span.startMeters);
    const endSeconds = timeAtDistance(points, span.endMeters);
    if (startSeconds === null || endSeconds === null || endSeconds <= startSeconds) continue;
    bands.push({ ...span, startX: startSeconds / 60, endX: endSeconds / 60 });
  }
  return bands;
}

export type BandLabelDetail = 'full' | 'short' | 'none';

/** How much label a band of this pixel width can carry without crowding its neighbours. */
export function bandLabelDetail(widthPx: number): BandLabelDetail {
  if (widthPx >= 52) return 'full';
  if (widthPx >= 18) return 'short';
  return 'none';
}

/** Thins labels when columns are too narrow: every nth column keeps its label so none collide. */
export function labelEvery(columnWidthPx: number, labelWidthPx: number): number {
  if (!(columnWidthPx > 0)) return 1;
  return Math.max(1, Math.ceil(labelWidthPx / columnWidthPx));
}

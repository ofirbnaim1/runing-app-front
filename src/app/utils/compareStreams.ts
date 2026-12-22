import type { WorkoutComparisonResponseDto, WorkoutStreamPointDto } from '../api/contracts';
import { ltr, t } from '../i18n/i18n.ts';

// Run comparison, wave 2: every run's stream resampled on one distance grid, so the runs can be drawn
// over each other, read at one distance and placed on the map together.

export type CompareStreamMetric = 'pace' | 'hr' | 'elevation' | 'cadence';
export const COMPARE_STREAM_METRICS: readonly CompareStreamMetric[] = ['pace', 'hr', 'elevation', 'cadence'];

/** Grid step: 20 m. */
export const GRID_STEP_KM = 0.02;
/** Pace is the time over ±50 m, so a GPS jitter does not draw a spike. */
const PACE_HALF_WINDOW_KM = 0.05;
/** Heart rate, elevation and cadence are averaged over five grid cells (100 m). */
const SMOOTH_CELLS = 2;

export type GridRun = {
  activityId: string;
  /** Grid cell k sits at k × GRID_STEP_KM from the run's start (or from its main set when aligned). */
  values: Record<CompareStreamMetric, Array<number | null>>;
  /** Seconds since grid cell 0. */
  seconds: Array<number | null>;
  lat: Array<number | null>;
  lon: Array<number | null>;
};

type Track = { km: number[]; sec: number[]; source: WorkoutStreamPointDto[] };

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Points with a distance and a time, distance never going back. */
function toTrack(points: ReadonlyArray<WorkoutStreamPointDto>): Track {
  const track: Track = { km: [], sec: [], source: [] };
  let last = -Infinity;
  for (const point of points) {
    if (!finite(point.d) || !finite(point.t) || point.d < last) continue;
    last = point.d;
    track.km.push(point.d / 1000);
    track.sec.push(point.t);
    track.source.push(point);
  }
  return track;
}

/** First index with km[i] >= x (km.length when none). */
function lowerBound(km: ReadonlyArray<number>, x: number) {
  let lo = 0;
  let hi = km.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (km[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function secondsAt(track: Track, x: number): number | null {
  const { km, sec } = track;
  if (km.length < 2 || x < km[0] || x > km[km.length - 1]) return null;
  const i = lowerBound(km, x);
  if (km[i] === x || i === 0) return sec[i];
  const span = km[i] - km[i - 1];
  return span > 0 ? sec[i - 1] + ((x - km[i - 1]) / span) * (sec[i] - sec[i - 1]) : sec[i];
}

function nearest(track: Track, x: number): WorkoutStreamPointDto | null {
  const { km } = track;
  if (km.length === 0 || x < km[0] || x > km[km.length - 1]) return null;
  const i = lowerBound(km, x);
  if (i === 0) return track.source[0];
  if (i >= km.length) return track.source[km.length - 1];
  return x - km[i - 1] <= km[i] - x ? track.source[i - 1] : track.source[i];
}

function pick(point: WorkoutStreamPointDto | null, metric: Exclude<CompareStreamMetric, 'pace'>): number | null {
  if (!point) return null;
  const value = metric === 'hr' ? point.hr : metric === 'cadence' ? point.cad : point.alt;
  if (!finite(value)) return null;
  return metric !== 'elevation' && value <= 0 ? null : value;
}

function smooth(values: ReadonlyArray<number | null>): Array<number | null> {
  return values.map((value, index) => {
    if (value === null) return null;
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, index - SMOOTH_CELLS); k <= Math.min(values.length - 1, index + SMOOTH_CELLS); k += 1) {
      const near = values[k];
      if (near !== null) {
        sum += near;
        count += 1;
      }
    }
    return sum / count;
  });
}

/**
 * Resamples one stream on the shared grid. `offsetKm` moves cell 0 to that distance (the main-set start when the
 * runs are aligned); the stretch before it is left out.
 */
export function resampleRun(activityId: string, points: ReadonlyArray<WorkoutStreamPointDto>, offsetKm = 0): GridRun | null {
  const track = toTrack(points);
  if (track.km.length < 2) return null;
  const end = track.km[track.km.length - 1];
  const cells = Math.floor((end - offsetKm) / GRID_STEP_KM + 1e-9) + 1;
  if (cells < 2) return null;
  const run: GridRun = {
    activityId,
    values: { pace: [], hr: [], elevation: [], cadence: [] },
    seconds: [],
    lat: [],
    lon: [],
  };
  // A stream's first sample is often a few metres in: the clock starts there when cell 0 lies before it.
  const zero = secondsAt(track, Math.max(offsetKm, track.km[0]));
  for (let k = 0; k < cells; k += 1) {
    const x = offsetKm + k * GRID_STEP_KM;
    const here = secondsAt(track, x);
    run.seconds.push(here !== null && zero !== null ? here - zero : null);
    const from = Math.max(track.km[0], x - PACE_HALF_WINDOW_KM);
    const to = Math.min(end, x + PACE_HALF_WINDOW_KM);
    const a = secondsAt(track, from);
    const b = secondsAt(track, to);
    const pace = a !== null && b !== null && to - from > 0.02 ? (b - a) / (to - from) : null;
    // A walk or a stop (slower than 15:00/km) is a gap, not a pace.
    run.values.pace.push(pace !== null && pace > 0 && pace < 900 ? pace : null);
    const point = nearest(track, x);
    run.values.hr.push(pick(point, 'hr'));
    run.values.elevation.push(pick(point, 'elevation'));
    run.values.cadence.push(pick(point, 'cadence'));
    run.lat.push(point && finite(point.lat) && point.lat !== 0 ? point.lat : null);
    run.lon.push(point && finite(point.lon) && point.lon !== 0 ? point.lon : null);
  }
  run.values.hr = smooth(run.values.hr);
  run.values.elevation = smooth(run.values.elevation);
  run.values.cadence = smooth(run.values.cadence);
  return run;
}

/**
 * Distance of the run's first work rep from its start, from the comparison's step rows: the steps before the first
 * rep added up. null when the run has no rep (no main set to align on).
 */
export function mainSetStartKm(comparison: Pick<WorkoutComparisonResponseDto, 'splitSeries'>, activityId: string): number | null {
  let km = 0;
  for (const point of comparison.splitSeries ?? []) {
    const value = point.values.find((entry) => entry.activityId === activityId);
    if (point.role === 'work') return value ? km : null;
    km += value?.actualDistanceKm ?? 0;
  }
  return null;
}

/** Metrics that at least one run carries. */
export function availableStreamMetrics(runs: ReadonlyArray<GridRun>): CompareStreamMetric[] {
  return COMPARE_STREAM_METRICS.filter((metric) => runs.some((run) => run.values[metric].some((value) => value !== null)));
}

/** Number of grid cells shared by the longest run. */
export function gridLength(runs: ReadonlyArray<GridRun>) {
  return runs.reduce((max, run) => Math.max(max, run.seconds.length), 0);
}

export function cellAtKm(km: number) {
  return Math.max(0, Math.round(km / GRID_STEP_KM));
}

/** "12s ahead" / "8s behind": the run against the reference at the same distance (time since cell 0). */
export function describeTimeGap(run: GridRun, reference: GridRun, cell: number): { ahead: boolean; text: string } | null {
  const mine = run.seconds[cell];
  const theirs = reference.seconds[cell];
  if (mine == null || theirs == null) return null;
  const diff = Math.round(mine - theirs);
  if (diff === 0) return { ahead: false, text: t('Level with the reference') };
  const value = ltr(`${Math.abs(diff)}s`);
  return diff < 0 ? { ahead: true, text: t('{value} ahead', { value }) } : { ahead: false, text: t('{value} behind', { value }) };
}

/** Round values inside the range for the value axis: pace on 15 s steps and up, the rest on 1/2/5 steps. */
export function niceTicks(range: { lo: number; hi: number }, metric: CompareStreamMetric, target = 3): number[] {
  const steps = metric === 'pace' ? [5, 10, 15, 30, 60, 120, 300] : [1, 2, 5, 10, 20, 50, 100, 200, 500];
  const span = range.hi - range.lo;
  const step = steps.find((candidate) => span / candidate <= target + 1) ?? steps[steps.length - 1];
  const ticks: number[] = [];
  for (let value = Math.ceil(range.lo / step) * step; value <= range.hi; value += step) ticks.push(value);
  return ticks;
}

/**
 * The range widened to whole steps of `niceTicks`, like Garmin Connect: the bottom and top edges are labelled
 * values and every gap between two labels is the same height.
 */
export function snapRange(range: { lo: number; hi: number }, metric: CompareStreamMetric, target = 3): { lo: number; hi: number } {
  const steps = metric === 'pace' ? [5, 10, 15, 30, 60, 120, 300] : [1, 2, 5, 10, 20, 50, 100, 200, 500];
  const span = range.hi - range.lo;
  if (!(span > 0)) return range;
  const step = steps.find((candidate) => span / candidate <= target + 1) ?? steps[steps.length - 1];
  return { lo: Math.floor(range.lo / step + 1e-9) * step, hi: Math.ceil(range.hi / step - 1e-9) * step };
}

/** Low and high of a metric over all runs, padded a little; null when no run carries it. */
export function metricRange(runs: ReadonlyArray<GridRun>, metric: CompareStreamMetric): { lo: number; hi: number } | null {
  const all: number[] = [];
  runs.forEach((run) => run.values[metric].forEach((value) => {
    if (value !== null) all.push(value);
  }));
  if (all.length === 0) return null;
  // Pace drops its slowest 3% (stops at the end of a rep would flatten every other line).
  const sorted = [...all].sort((a, b) => a - b);
  const lo = sorted[0];
  const hi = metric === 'pace' ? sorted[Math.max(0, Math.floor(sorted.length * 0.97) - 1)] : sorted[sorted.length - 1];
  const pad = Math.max((hi - lo) * 0.08, metric === 'pace' ? 5 : 1);
  return { lo: lo - pad, hi: hi + pad };
}

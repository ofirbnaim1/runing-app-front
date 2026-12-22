// Pure helpers for the route-and-data card (sketch A, 2026-10-19): one strip per metric sharing an x axis,
// a selected range with its averages, zoom to a range, axis ticks and the segments a tap selects.
// No React and no DOM, so they run under `node --test`.
import type { WorkoutStreamPointDto } from '../api/contracts.ts';
import type { PlanStepKind, PlanStepSpan } from './planOverlay.ts';
import { nearestIndex, pickOverlayValue, type OverlayXMode, type ScrubTrack } from './streamOverlay.ts';
import { formatSplitTime } from './workoutStreams.ts';

export type StripMetric = 'pace' | 'hr' | 'elevation' | 'cadence';
export const STRIP_METRICS: readonly StripMetric[] = ['pace', 'hr', 'elevation', 'cadence'];

/** Inclusive indexes into the stream points, start <= end. Kept as indexes so it survives the km/time switch. */
export interface IndexRange {
  start: number;
  end: number;
}

/** The visible stretch of the x axis (km, or minutes in time mode). */
export interface XDomain {
  min: number;
  max: number;
}

/** Same climb rule as the backend: the anchor moves on any change of at least 2 m and only rises count. */
export const CLIMB_HYSTERESIS_METERS = 2;
/** No padding: the side scale widens the range to whole steps (snapStripScale), which leaves the room. */
const Y_PAD_RATIO = 0;
const MIN_Y_SPAN: Record<StripMetric, number> = { pace: 20, hr: 6, elevation: 6, cadence: 6 };
/** A km segment shorter than this at the end of the run is not offered as its own segment. */
const MIN_LAST_KM_METERS = 100;

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The strips this run can draw: at least two samples of the metric. */
export function availableStripMetrics(points: ReadonlyArray<WorkoutStreamPointDto>): StripMetric[] {
  return STRIP_METRICS.filter((metric) => {
    let count = 0;
    for (const point of points) {
      if (pickOverlayValue(point, metric) !== null) count += 1;
      if (count >= 2) return true;
    }
    return false;
  });
}

export function normalizeRange(a: number, b: number): IndexRange {
  return a <= b ? { start: a, end: b } : { start: b, end: a };
}

export function sameRange(a: IndexRange | null | undefined, b: IndexRange | null | undefined): boolean {
  return !!a && !!b && a.start === b.start && a.end === b.end;
}

/** Position on the track of a stream index (nearest point that has an x). Null on an empty track. */
export function xAtIndex(track: ScrubTrack, index: number): number | null {
  const at = nearestIndex(track.indexes, index);
  return at < 0 ? null : track.xs[at];
}

/** The x domain of the whole run, or of the zoomed range. Null when the track cannot draw. */
export function trackDomain(track: ScrubTrack, zoom: IndexRange | null): XDomain | null {
  if (track.xs.length < 2) return null;
  const full: XDomain = { min: track.xs[0], max: track.xs[track.xs.length - 1] };
  if (!(full.max > full.min)) return null;
  if (!zoom) return full;
  const min = xAtIndex(track, zoom.start);
  const max = xAtIndex(track, zoom.end);
  return min !== null && max !== null && max > min ? { min, max } : full;
}

/** Stream index under a pointer at `ratio` (0 = left edge, 1 = right edge) of the domain. */
export function indexAtRatio(track: ScrubTrack, domain: XDomain, ratio: number): number | null {
  const clamped = Math.min(1, Math.max(0, ratio));
  const at = nearestIndex(track.xs, domain.min + clamped * (domain.max - domain.min));
  return at < 0 ? null : track.indexes[at];
}

/** Horizontal pixel of a domain x. */
export function xToPx(domain: XDomain, x: number, width: number): number {
  return ((x - domain.min) / (domain.max - domain.min)) * width;
}

export interface StripSeries {
  metric: StripMetric;
  /** Bucket centres (domain x) and mean values; null where the bucket has no data (the line breaks there). */
  buckets: Array<{ x: number; y: number } | null>;
  /** Y range after padding; for pace min is the fast end. */
  min: number;
  max: number;
  /** Pace: faster (smaller) is drawn higher. */
  inverted: boolean;
}

function percentile(sorted: ReadonlyArray<number>, ratio: number): number {
  const position = Math.min(sorted.length - 1, Math.max(0, Math.round(ratio * (sorted.length - 1))));
  return sorted[position];
}

/**
 * One metric averaged per pixel bucket over the visible domain. Pace takes its range from the 2nd-98th
 * percentile so a short stop or a GPS spike never flattens the line; the rest use min/max.
 */
export function buildStripSeries(
  points: ReadonlyArray<WorkoutStreamPointDto>,
  track: ScrubTrack,
  metric: StripMetric,
  domain: XDomain,
  bucketCount: number,
): StripSeries | null {
  const count = Math.max(2, Math.round(bucketCount));
  const span = domain.max - domain.min;
  if (!(span > 0)) return null;
  const sums = new Array<number>(count).fill(0);
  const counts = new Array<number>(count).fill(0);
  const values: number[] = [];
  for (let at = 0; at < track.xs.length; at += 1) {
    const x = track.xs[at];
    if (x < domain.min - 1e-9 || x > domain.max + 1e-9) continue;
    const value = pickOverlayValue(points[track.indexes[at]], metric);
    if (value === null) continue;
    const bucket = Math.min(count - 1, Math.max(0, Math.floor(((x - domain.min) / span) * count)));
    sums[bucket] += value;
    counts[bucket] += 1;
    values.push(value);
  }
  if (values.length < 2) return null;
  const buckets = sums.map((sum, bucket) => (counts[bucket] > 0 ? { x: domain.min + ((bucket + 0.5) / count) * span, y: sum / counts[bucket] } : null));
  const sorted = [...values].sort((a, b) => a - b);
  let low = metric === 'pace' ? percentile(sorted, 0.02) : sorted[0];
  let high = metric === 'pace' ? percentile(sorted, 0.98) : sorted[sorted.length - 1];
  if (high - low < MIN_Y_SPAN[metric]) {
    const mid = (low + high) / 2;
    low = mid - MIN_Y_SPAN[metric] / 2;
    high = mid + MIN_Y_SPAN[metric] / 2;
  }
  const pad = (high - low) * Y_PAD_RATIO;
  return { metric, buckets, min: low - pad, max: high + pad, inverted: metric === 'pace' };
}

export interface YTick {
  value: number;
  label: string;
}

// Round steps for the value scale beside each strip, like the watch app: pace in seconds per km, the rest in units.
const PACE_Y_STEPS = [5, 10, 15, 20, 30, 60, 120, 300];
const UNIT_Y_STEPS = [1, 2, 5, 10, 20, 30, 40, 50, 100, 200, 250, 500, 1000];

/**
 * The strip's scale as Garmin Connect draws it: the range widened to whole steps, so the bottom and the top edge
 * are labelled values and every gap between two labels is the same height. Picks the smallest round step that
 * keeps the labels (edges included) within `maxTicks`.
 */
export function snapStripScale<T extends Pick<StripSeries, 'metric' | 'min' | 'max'>>(series: T, maxTicks = 3): { series: T; ticks: YTick[] } {
  const span = series.max - series.min;
  if (!(span > 0) || maxTicks < 2) return { series, ticks: [] };
  const steps = series.metric === 'pace' ? PACE_Y_STEPS : UNIT_Y_STEPS;
  const count = (step: number) => Math.ceil(series.max / step - 1e-9) - Math.floor(series.min / step + 1e-9) + 1;
  const step = steps.find((candidate) => count(candidate) <= maxTicks) ?? steps[steps.length - 1];
  const min = Math.floor(series.min / step + 1e-9) * step;
  const max = Math.ceil(series.max / step - 1e-9) * step;
  const ticks: YTick[] = [];
  for (let value = min; value <= max + 1e-9; value += step) {
    if (series.metric === 'pace' && value <= 0) continue;
    const whole = Math.round(value);
    ticks.push({ value, label: series.metric === 'pace' ? `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}` : String(whole) });
  }
  return { series: { ...series, min, max }, ticks };
}

/** Vertical pixel of a value inside a strip of `height` (clamped to the strip). */
export function stripY(series: Pick<StripSeries, 'min' | 'max' | 'inverted'>, value: number, height: number): number {
  const ratio = Math.min(1, Math.max(0, (value - series.min) / (series.max - series.min)));
  return series.inverted ? ratio * height : (1 - ratio) * height;
}

function runs(series: StripSeries, domain: XDomain, width: number, height: number): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [];
  let current: Array<[number, number]> = [];
  for (const bucket of series.buckets) {
    if (!bucket) {
      if (current.length > 0) out.push(current);
      current = [];
      continue;
    }
    current.push([xToPx(domain, bucket.x, width), stripY(series, bucket.y, height)]);
  }
  if (current.length > 0) out.push(current);
  return out;
}

/** SVG path of the strip line; a bucket without data starts a new sub-path. */
export function stripPath(series: StripSeries, domain: XDomain, width: number, height: number): string {
  return runs(series, domain, width, height)
    .map((run) => run.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' '))
    .join(' ');
}

/** Closed area under the line down to the strip's floor (the elevation strip). */
export function stripAreaPath(series: StripSeries, domain: XDomain, width: number, height: number): string {
  return runs(series, domain, width, height)
    .filter((run) => run.length > 1)
    .map((run) => {
      const line = run.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
      return `${line} L${run[run.length - 1][0].toFixed(1)} ${height} L${run[0][0].toFixed(1)} ${height} Z`;
    })
    .join(' ');
}

/** The metric at one point; pace, heart rate and cadence are lightly averaged with their neighbours. */
export function stripValueAt(points: ReadonlyArray<WorkoutStreamPointDto>, index: number, metric: StripMetric, radius = 2): number | null {
  if (index < 0 || index >= points.length) return null;
  if (metric === 'elevation') {
    for (let step = 0; step <= radius; step += 1) {
      for (const at of step === 0 ? [index] : [index - step, index + step]) {
        if (at < 0 || at >= points.length) continue;
        const value = pickOverlayValue(points[at], 'elevation');
        if (value !== null) return value;
      }
    }
    return null;
  }
  let sum = 0;
  let count = 0;
  for (let at = Math.max(0, index - radius); at <= Math.min(points.length - 1, index + radius); at += 1) {
    const value = pickOverlayValue(points[at], metric);
    if (value !== null) {
      sum += value;
      count += 1;
    }
  }
  return count > 0 ? sum / count : null;
}

export interface RangeStats {
  distanceMeters: number | null;
  seconds: number | null;
  /** Moving pace in s/km: time while moving over the distance. */
  pace: number | null;
  /** Time-weighted means. */
  hr: number | null;
  cadence: number | null;
  /** Metres climbed (2 m hysteresis). */
  climb: number | null;
}

/** Gaps longer than this (auto pause, lost signal) count only up to it. */
function sampleGapCap(points: ReadonlyArray<WorkoutStreamPointDto>): number {
  const gaps: number[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const gap = points[index].t - points[index - 1].t;
    if (finite(gap) && gap > 0) gaps.push(gap);
  }
  if (gaps.length === 0) return 10;
  gaps.sort((a, b) => a - b);
  return Math.max(10, gaps[Math.floor(gaps.length / 2)] * 4);
}

/** Climb in metres over a list of altitudes, with the backend's 2 m hysteresis. */
export function climbMeters(altitudes: ReadonlyArray<number>): number {
  if (altitudes.length === 0) return 0;
  let anchor = altitudes[0];
  let climb = 0;
  for (const altitude of altitudes) {
    if (altitude - anchor >= CLIMB_HYSTERESIS_METERS) {
      climb += altitude - anchor;
      anchor = altitude;
    } else if (anchor - altitude >= CLIMB_HYSTERESIS_METERS) {
      anchor = altitude;
    }
  }
  return climb;
}

/** Distance, time and averages of a stretch of the run. Fields are null when the stream does not carry them. */
export function rangeStats(points: ReadonlyArray<WorkoutStreamPointDto>, range: IndexRange): RangeStats {
  const start = Math.max(0, Math.min(range.start, range.end));
  const end = Math.min(points.length - 1, Math.max(range.start, range.end));
  const empty: RangeStats = { distanceMeters: null, seconds: null, pace: null, hr: null, cadence: null, climb: null };
  if (end < start) return empty;
  const cap = sampleGapCap(points);
  let firstD: number | null = null;
  let lastD: number | null = null;
  let movingSeconds = 0;
  const weighted = { hr: { sum: 0, weight: 0, plain: 0, count: 0 }, cadence: { sum: 0, weight: 0, plain: 0, count: 0 } };
  const altitudes: number[] = [];
  for (let index = start; index <= end; index += 1) {
    const point = points[index];
    if (finite(point.d)) {
      if (firstD === null) firstD = point.d;
      lastD = point.d;
    }
    if (finite(point.alt)) altitudes.push(point.alt);
    const gap = index > start ? Math.min(cap, Math.max(0, point.t - points[index - 1].t)) : 0;
    if (index > start && pickOverlayValue(point, 'pace') !== null) movingSeconds += gap;
    for (const metric of ['hr', 'cadence'] as const) {
      const value = pickOverlayValue(point, metric);
      if (value === null) continue;
      weighted[metric].sum += value * gap;
      weighted[metric].weight += gap;
      weighted[metric].plain += value;
      weighted[metric].count += 1;
    }
  }
  const mean = (entry: { sum: number; weight: number; plain: number; count: number }) =>
    entry.weight > 0 ? entry.sum / entry.weight : entry.count > 0 ? entry.plain / entry.count : null;
  const distanceMeters = firstD !== null && lastD !== null ? Math.max(0, lastD - firstD) : null;
  const seconds = finite(points[end].t) && finite(points[start].t) ? Math.max(0, points[end].t - points[start].t) : null;
  return {
    distanceMeters,
    seconds,
    pace: distanceMeters !== null && distanceMeters >= 20 && movingSeconds > 0 ? movingSeconds / (distanceMeters / 1000) : null,
    hr: mean(weighted.hr),
    cadence: mean(weighted.cadence),
    climb: altitudes.length >= 2 ? climbMeters(altitudes) : null,
  };
}

export interface AxisTick {
  value: number;
  label: string;
}

const DISTANCE_STEPS = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20];
const TIME_STEPS_MINUTES = [0.5, 1, 2, 5, 10, 15, 20, 30, 60];

/** Readable ticks inside the domain (km, or minutes labelled m:ss / h:mm:ss in time mode). */
export function axisTicks(domain: XDomain, mode: OverlayXMode, maxTicks = 6): AxisTick[] {
  const span = domain.max - domain.min;
  if (!(span > 0)) return [];
  const steps = mode === 'distance' ? DISTANCE_STEPS : TIME_STEPS_MINUTES;
  const step = steps.find((candidate) => span / candidate <= maxTicks) ?? steps[steps.length - 1];
  const decimals = step >= 1 ? 0 : step === 0.25 ? 2 : 1;
  const ticks: AxisTick[] = [];
  for (let k = Math.ceil(domain.min / step - 1e-9); k * step <= domain.max + 1e-9; k += 1) {
    const value = Number((k * step).toFixed(4));
    ticks.push({ value, label: mode === 'distance' ? value.toFixed(decimals) : formatSplitTime(value * 60) });
  }
  return ticks;
}

export type SegmentKind = PlanStepKind | 'km';

export interface StripSegment {
  key: string;
  kind: SegmentKind;
  /** Rep / progression segment / km number; null for warm-up, cool-down and recovery. */
  number: number | null;
  range: IndexRange;
}

/** Stream index range covering metres [startMeters, endMeters]; null without a distance track. */
export function rangeForMeters(distanceTrack: ScrubTrack, startMeters: number, endMeters: number): IndexRange | null {
  if (distanceTrack.xs.length < 2) return null;
  const from = nearestIndex(distanceTrack.xs, startMeters / 1000);
  const to = nearestIndex(distanceTrack.xs, endMeters / 1000);
  if (to <= from) return null;
  return { start: distanceTrack.indexes[from], end: distanceTrack.indexes[to] };
}

/** The planned steps as selectable segments; work steps are numbered in order. */
export function planSegments(spans: ReadonlyArray<PlanStepSpan> | undefined, distanceTrack: ScrubTrack): StripSegment[] {
  const out: StripSegment[] = [];
  let work = 0;
  for (const span of spans ?? []) {
    const range = rangeForMeters(distanceTrack, span.startMeters, span.endMeters);
    if (!range) continue;
    if (span.kind === 'work') work += 1;
    out.push({ key: span.key, kind: span.kind, number: span.kind === 'work' ? work : null, range });
  }
  return out;
}

/** Whole kilometres as selectable segments (a short last stretch joins nothing and is left out). */
export function kmSegments(distanceTrack: ScrubTrack): StripSegment[] {
  if (distanceTrack.xs.length < 2) return [];
  const totalMeters = distanceTrack.xs[distanceTrack.xs.length - 1] * 1000;
  const out: StripSegment[] = [];
  for (let km = 0; km * 1000 < totalMeters; km += 1) {
    const endMeters = Math.min((km + 1) * 1000, totalMeters);
    if (endMeters - km * 1000 < MIN_LAST_KM_METERS) break;
    const range = rangeForMeters(distanceTrack, km * 1000, endMeters);
    if (range) out.push({ key: `km-${km + 1}`, kind: 'km', number: km + 1, range });
  }
  return out;
}

/** The segment holding a stream index; on a shared boundary the later segment wins. */
export function segmentAt(segments: ReadonlyArray<StripSegment>, index: number): StripSegment | null {
  let found: StripSegment | null = null;
  for (const segment of segments) {
    if (index >= segment.range.start && index <= segment.range.end) found = segment;
  }
  return found;
}

/** The segment that exactly matches a selection (its name is shown), else null. */
export function matchSegment(segments: ReadonlyArray<StripSegment>, range: IndexRange | null): StripSegment | null {
  if (!range) return null;
  return segments.find((segment) => sameRange(segment.range, range)) ?? null;
}

/** Previous/next segment from a selection, for the arrow keys. */
export function stepSegment(segments: ReadonlyArray<StripSegment>, current: IndexRange | null, direction: 1 | -1): StripSegment | null {
  if (segments.length === 0) return null;
  if (!current) return direction > 0 ? segments[0] : segments[segments.length - 1];
  const exact = segments.findIndex((segment) => sameRange(segment.range, current));
  if (exact >= 0) return segments[Math.min(segments.length - 1, Math.max(0, exact + direction))];
  if (direction > 0) return segments.find((segment) => segment.range.start >= current.end) ?? segments[segments.length - 1];
  return [...segments].reverse().find((segment) => segment.range.end <= current.start) ?? segments[0];
}

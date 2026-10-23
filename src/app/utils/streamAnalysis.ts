// Pure helpers for run analysis from the stream: grade %, lap/split grade, stream time at a distance.
// No React and no DOM, so they run under `node --test`.
import type { WorkoutKmSplitDto, WorkoutStreamPointDto } from '../api/contracts.ts';

/** Grade is clamped here: GPS/baro noise beyond this is never a real running slope. */
export const MAX_GRADE_PERCENT = 30;
/** Total window the chart grade is measured over (metres): long enough to ignore altitude noise. */
export const GRADE_WINDOW_METERS = 100;
/** Laps/splits shorter than this have no meaningful net grade. */
export const MIN_GRADE_SPAN_METERS = 50;
/** Lap distances rarely sum to exactly the stream distance; allow this much overshoot at the end. */
const BOUNDARY_TOLERANCE_METERS = 150;

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export interface AltitudeProfile {
  /** Cumulative distance in metres, strictly increasing. */
  d: number[];
  /** Altitude in metres at each distance. */
  alt: number[];
}

/** Altitude over distance from the stream points; null when fewer than two usable samples. */
export function buildAltitudeProfile(points: ReadonlyArray<WorkoutStreamPointDto> | null | undefined): AltitudeProfile | null {
  if (!points) return null;
  const d: number[] = [];
  const alt: number[] = [];
  for (const point of points) {
    if (!finite(point.d) || !finite(point.alt) || point.d < 0) continue;
    if (d.length > 0 && point.d <= d[d.length - 1]) continue; // standing or out-of-order sample
    d.push(point.d);
    alt.push(point.alt);
  }
  return d.length >= 2 ? { d, alt } : null;
}

/** Altitude at a distance (linear between samples). Null outside the profile (small overshoot clamps). */
export function altitudeAtDistance(profile: AltitudeProfile, meters: number): number | null {
  const { d, alt } = profile;
  const last = d.length - 1;
  if (!finite(meters)) return null;
  if (meters < d[0]) return meters >= d[0] - BOUNDARY_TOLERANCE_METERS ? alt[0] : null;
  if (meters > d[last]) return meters <= d[last] + BOUNDARY_TOLERANCE_METERS ? alt[last] : null;
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (d[mid] <= meters) low = mid;
    else high = mid;
  }
  const span = d[high] - d[low];
  return span > 0 ? alt[low] + ((alt[high] - alt[low]) * (meters - d[low])) / span : alt[low];
}

function clampGrade(value: number): number {
  return Math.max(-MAX_GRADE_PERCENT, Math.min(MAX_GRADE_PERCENT, value));
}

/** Net grade % between two distances (metres): net elevation change / distance. Null when too short or out of range. */
export function gradeBetween(profile: AltitudeProfile | null, startMeters: number, endMeters: number): number | null {
  if (!profile) return null;
  const length = endMeters - startMeters;
  if (!(length >= MIN_GRADE_SPAN_METERS)) return null;
  const a = altitudeAtDistance(profile, startMeters);
  const b = altitudeAtDistance(profile, endMeters);
  if (a === null || b === null) return null;
  return clampGrade(((b - a) / length) * 100);
}

/** Cumulative [start, end] metres for each lap, in lap order. */
export function lapBoundaries(laps: ReadonlyArray<{ lapIndex: number; distanceKm: number }>): Array<{ lapIndex: number; startMeters: number; endMeters: number }> {
  const sorted = [...laps].sort((x, y) => x.lapIndex - y.lapIndex);
  let cursor = 0;
  return sorted.map((lap) => {
    const meters = finite(lap.distanceKm) && lap.distanceKm > 0 ? lap.distanceKm * 1000 : 0;
    const boundary = { lapIndex: lap.lapIndex, startMeters: cursor, endMeters: cursor + meters };
    cursor += meters;
    return boundary;
  });
}

/** Grade % per lap (by lapIndex), interpolating the stream altitude at the cumulative lap boundaries. */
export function lapGrades(laps: ReadonlyArray<{ lapIndex: number; distanceKm: number }>, profile: AltitudeProfile | null): Map<number, number | null> {
  const out = new Map<number, number | null>();
  for (const boundary of lapBoundaries(laps)) out.set(boundary.lapIndex, gradeBetween(profile, boundary.startMeters, boundary.endMeters));
  return out;
}

/** Grade % per km split, in split order. */
export function splitGrades(splits: ReadonlyArray<Pick<WorkoutKmSplitDto, 'distanceMeters'>>, profile: AltitudeProfile | null): Array<number | null> {
  let cursor = 0;
  return splits.map((split) => {
    const meters = finite(split.distanceMeters) && split.distanceMeters > 0 ? split.distanceMeters : 0;
    const grade = gradeBetween(profile, cursor, cursor + meters);
    cursor += meters;
    return grade;
  });
}

/** "+3.2%", "−1.4%", "0.0%"; em dash when unknown. Uses a real minus sign. */
export function formatGrade(value: number | null | undefined, withUnit = true): string {
  if (!finite(value)) return '—';
  const rounded = Math.round(value * 10) / 10;
  const body = Math.abs(rounded).toFixed(1);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${body}${withUnit ? '%' : ''}`;
}

/**
 * Smoothed signed grade % at every stream point (null where it cannot be measured).
 * Altitude is lightly averaged, then the slope is taken over a ~100 m window centred on the point,
 * and clamped, so a noisy barometer never draws spikes.
 */
export function computeGradeSeries(
  points: ReadonlyArray<WorkoutStreamPointDto>,
  windowMeters = GRADE_WINDOW_METERS,
): Array<number | null> {
  const profile = buildAltitudeProfile(points);
  const out: Array<number | null> = points.map(() => null);
  if (!profile) return out;
  const half = windowMeters / 2;
  // Smooth the altitude with a short moving average (about +-25 m) before differencing.
  const smoothHalf = Math.min(25, half / 2);
  const smoothed: AltitudeProfile = { d: profile.d, alt: profile.alt.map((_, index) => averageAround(profile, index, smoothHalf)) };
  const total = profile.d[profile.d.length - 1];
  points.forEach((point, index) => {
    if (!finite(point.d)) return;
    const start = Math.max(0, point.d - half);
    const end = Math.min(total, point.d + half);
    if (end - start < Math.min(windowMeters / 2, MIN_GRADE_SPAN_METERS)) return;
    const a = altitudeAtDistance(smoothed, start);
    const b = altitudeAtDistance(smoothed, end);
    if (a === null || b === null) return;
    out[index] = clampGrade(((b - a) / (end - start)) * 100);
  });
  return out;
}

function averageAround(profile: AltitudeProfile, index: number, halfMeters: number): number {
  const center = profile.d[index];
  let sum = 0;
  let count = 0;
  for (let i = index; i >= 0 && center - profile.d[i] <= halfMeters; i -= 1) {
    sum += profile.alt[i];
    count += 1;
  }
  for (let i = index + 1; i < profile.d.length && profile.d[i] - center <= halfMeters; i += 1) {
    sum += profile.alt[i];
    count += 1;
  }
  return sum / count;
}

/** Stream elapsed seconds at a distance in metres (linear). Null without a usable distance/time stream. */
export function timeAtDistance(points: ReadonlyArray<WorkoutStreamPointDto>, meters: number): number | null {
  let prev: { d: number; t: number } | null = null;
  for (const point of points) {
    if (!finite(point.d) || !finite(point.t)) continue;
    if (prev && point.d > prev.d && meters <= point.d) {
      if (meters <= prev.d) return prev.t;
      return prev.t + ((point.t - prev.t) * (meters - prev.d)) / (point.d - prev.d);
    }
    if (!prev || point.d > prev.d) prev = { d: point.d, t: point.t };
  }
  return prev && meters <= prev.d + BOUNDARY_TOLERANCE_METERS ? prev.t : null;
}

// Same pause rule as the server's stream builder (WorkoutStreamBuilder.PauseGapSeconds / StandingSpeedMetersPerSecond):
// a gap over 10 s covered slower than 0.5 m/s is a stop and is not moving time, as on the watch's laps.
const PAUSE_GAP_SECONDS = 10;
const STANDING_SPEED_METERS_PER_SECOND = 0.5;

/**
 * Moving seconds at a distance in metres: like timeAtDistance but on a clock that stops during pauses,
 * so a km that contains a stop reads the pace the watch shows. Null without a usable distance/time stream.
 */
export function movingTimeAtDistance(points: ReadonlyArray<WorkoutStreamPointDto>, meters: number): number | null {
  let prev: { d: number; t: number; m: number } | null = null;
  for (const point of points) {
    if (!finite(point.d) || !finite(point.t)) continue;
    if (!prev) { prev = { d: point.d, t: point.t, m: point.t }; continue; }
    const dt = point.t - prev.t;
    const moved = dt > 0 && (dt <= PAUSE_GAP_SECONDS || (point.d - prev.d) / dt >= STANDING_SPEED_METERS_PER_SECOND);
    const m = prev.m + (moved ? dt : 0);
    if (point.d > prev.d && meters <= point.d) {
      if (meters <= prev.d) return prev.m;
      return prev.m + ((m - prev.m) * (meters - prev.d)) / (point.d - prev.d);
    }
    prev = { d: Math.max(prev.d, point.d), t: point.t, m };
  }
  return prev && meters <= prev.d + BOUNDARY_TOLERANCE_METERS ? prev.m : null;
}

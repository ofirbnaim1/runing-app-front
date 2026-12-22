// Pure helpers for the combined stream chart and the 3D route map (no React, no DOM).
import type { WorkoutStreamDto, WorkoutStreamPointDto } from '../api/contracts.ts';
import { formatStreamPace, thin } from './workoutStreams.ts';
import { computeGradeSeries, formatGrade } from './streamAnalysis.ts';

export type OverlayMetric = 'pace' | 'hr' | 'elevation' | 'grade' | 'cadence';
export type OverlayXMode = 'distance' | 'time';

export const OVERLAY_METRICS: readonly OverlayMetric[] = ['pace', 'hr', 'elevation', 'grade', 'cadence'];
export const DEFAULT_OVERLAY_SELECTION: readonly OverlayMetric[] = ['hr', 'elevation'];
export const OVERLAY_STORAGE_KEY = 'rc.streamChart.metrics';
const MAX_OVERLAY_POINTS = 300;

export interface OverlayPoint {
  /** Distance in km, or elapsed minutes in time mode. */
  x: number;
  y: number;
  /** Index into the original stream points. */
  index: number;
}

export interface OverlaySeries {
  metric: OverlayMetric;
  points: OverlayPoint[];
  minY: number;
  maxY: number;
}

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function pickOverlayValue(point: WorkoutStreamPointDto, metric: OverlayMetric): number | null {
  // Grade is derived over a distance window, so it comes from buildOverlaySeries, not from one point.
  if (metric === 'grade') return null;
  const value = metric === 'pace' ? point.pace : metric === 'hr' ? point.hr : metric === 'cadence' ? point.cad : point.alt;
  if (!finite(value)) return null;
  if (metric !== 'elevation' && value <= 0) return null;
  return value;
}

function xOf(point: WorkoutStreamPointDto, mode: OverlayXMode): number | null {
  if (mode === 'time') return finite(point.t) && point.t >= 0 ? point.t / 60 : null;
  return finite(point.d) && point.d >= 0 ? point.d / 1000 : null;
}

/** One metric over distance (km) or time (min); null when fewer than two samples carry it. */
export function buildOverlaySeries(points: WorkoutStreamPointDto[], metric: OverlayMetric, mode: OverlayXMode = 'distance'): OverlaySeries | null {
  const usable: OverlayPoint[] = [];
  const grades = metric === 'grade' ? computeGradeSeries(points) : null;
  points.forEach((point, index) => {
    const y = grades ? grades[index] : pickOverlayValue(point, metric);
    const x = xOf(point, mode);
    if (y !== null && x !== null) usable.push({ x, y, index });
  });
  if (usable.length < 2) return null;
  const sampled = thin(usable, MAX_OVERLAY_POINTS);
  if (sampled[sampled.length - 1].x <= 0) return null;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of sampled) {
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  if (metric === 'pace') {
    // Standing samples would flatten the line: trim to the 2..98 percentile band.
    const sorted = sampled.map((point) => point.y).sort((a, b) => a - b);
    minY = sorted[Math.floor((sorted.length - 1) * 0.02)];
    maxY = sorted[Math.ceil((sorted.length - 1) * 0.98)];
  }
  if (metric === 'grade') {
    // Symmetric around zero so flat is the middle line and up/down read the same size.
    const sorted = sampled.map((point) => Math.abs(point.y)).sort((a, b) => a - b);
    const reach = Math.max(4, Math.ceil(sorted[Math.ceil((sorted.length - 1) * 0.98)]));
    return { metric, points: sampled, minY: -reach, maxY: reach };
  }
  if (maxY - minY < 1) {
    minY -= 1;
    maxY += 1;
  }
  return { metric, points: sampled, minY, maxY };
}

export function availableOverlayMetrics(points: WorkoutStreamPointDto[]): OverlayMetric[] {
  return OVERLAY_METRICS.filter((metric) => buildOverlaySeries(points, metric) !== null);
}

/** Largest x across the series (the shared x domain). */
export function sharedMaxX(series: ReadonlyArray<OverlaySeries>): number {
  let max = 0;
  for (const entry of series) max = Math.max(max, entry.points[entry.points.length - 1].x);
  return max;
}

/** Y pixel for a value; pace is inverted so faster (smaller) is higher. */
export function scaleY(series: Pick<OverlaySeries, 'metric' | 'minY' | 'maxY'>, value: number, height: number): number {
  const span = series.maxY - series.minY || 1;
  const ratio = Math.min(1, Math.max(0, (value - series.minY) / span));
  return series.metric === 'pace' ? ratio * height : (1 - ratio) * height;
}

export function overlayPath(series: OverlaySeries, maxX: number, width: number, height: number): string {
  return series.points
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${((point.x / maxX) * width).toFixed(1)} ${scaleY(series, point.y, height).toFixed(1)}`)
    .join(' ');
}

/** Closed path filling from the line down to the baseline (for the soft elevation backdrop). */
export function overlayAreaPath(series: OverlaySeries, maxX: number, width: number, height: number): string {
  const line = overlayPath(series, maxX, width, height);
  const last = series.points[series.points.length - 1];
  const first = series.points[0];
  return `${line} L${((last.x / maxX) * width).toFixed(1)} ${height} L${((first.x / maxX) * width).toFixed(1)} ${height} Z`;
}

/** Index of the entry whose x is nearest to `x` (xs ascending). -1 for an empty list. */
export function nearestIndex(xs: ReadonlyArray<number>, x: number): number {
  if (xs.length === 0) return -1;
  let low = 0;
  let high = xs.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (xs[mid] < x) low = mid + 1;
    else high = mid;
  }
  if (low > 0 && Math.abs(xs[low - 1] - x) <= Math.abs(xs[low] - x)) return low - 1;
  return low;
}

/** The sample of a series nearest to x. */
export function sampleAtX(series: OverlaySeries, x: number): OverlayPoint {
  return series.points[nearestIndex(series.points.map((point) => point.x), x)];
}

export interface ScrubTrack {
  /** Chart x of each usable stream point (km or minutes), ascending. */
  xs: number[];
  /** Index into the original stream points for each x. */
  indexes: number[];
}

/** Every stream point with an x position, so the scrub readout does not depend on which chips are on. */
export function buildScrubTrack(points: ReadonlyArray<WorkoutStreamPointDto>, mode: OverlayXMode): ScrubTrack {
  const xs: number[] = [];
  const indexes: number[] = [];
  points.forEach((point, index) => {
    const x = xOf(point, mode);
    if (x === null || (xs.length > 0 && x < xs[xs.length - 1])) return;
    xs.push(x);
    indexes.push(index);
  });
  return { xs, indexes };
}

export interface ScrubReadout {
  /** Index into the original stream points (drives the map marker). */
  index: number;
  timeSeconds: number | null;
  distanceMeters: number | null;
  pace: number | null;
  hr: number | null;
  elevation: number | null;
  grade: number | null;
}

function localAverage(points: ReadonlyArray<WorkoutStreamPointDto>, index: number, metric: 'pace' | 'hr', radius = 2): number | null {
  let sum = 0;
  let count = 0;
  for (let i = Math.max(0, index - radius); i <= Math.min(points.length - 1, index + radius); i += 1) {
    const value = pickOverlayValue(points[i], metric);
    if (value !== null) {
      sum += value;
      count += 1;
    }
  }
  return count > 0 ? sum / count : null;
}

/** Time, distance, pace, HR, elevation and grade at the point nearest to x; pace and HR are lightly averaged. */
export function readoutAtX(track: ScrubTrack, points: ReadonlyArray<WorkoutStreamPointDto>, grades: ReadonlyArray<number | null>, x: number): ScrubReadout | null {
  const at = nearestIndex(track.xs, x);
  if (at < 0) return null;
  const index = track.indexes[at];
  const point = points[index];
  return {
    index,
    timeSeconds: finite(point.t) ? point.t : null,
    distanceMeters: finite(point.d) ? point.d : null,
    pace: localAverage(points, index, 'pace'),
    hr: localAverage(points, index, 'hr'),
    elevation: finite(point.alt) ? point.alt : null,
    grade: grades[index] ?? null,
  };
}

/** Pointer position to a data x, clamped to the plot (all values in the same pixel space). */
export function pointerToX(pointerPx: number, plotLeftPx: number, plotWidthPx: number, maxX: number): number {
  if (!(plotWidthPx > 0)) return 0;
  const ratio = Math.min(1, Math.max(0, (pointerPx - plotLeftPx) / plotWidthPx));
  return ratio * maxX;
}

export function formatOverlayValue(metric: OverlayMetric, value: number): string {
  if (metric === 'pace') return formatStreamPace(value);
  if (metric === 'grade') return formatGrade(value, false);
  return String(Math.round(value));
}

export function overlayUnit(metric: OverlayMetric): string {
  return metric === 'pace' ? '/km' : metric === 'hr' ? 'bpm' : metric === 'cadence' ? 'spm' : metric === 'grade' ? '%' : 'm';
}

/** Tick values for the time axis, in minutes. */
export function timeXTicks(maxMinutes: number): number[] {
  if (!(maxMinutes > 0)) return [0];
  const steps = [1, 2, 5, 10, 15, 30, 60];
  const step = steps.find((candidate) => maxMinutes / candidate <= 6) ?? 60;
  const ticks: number[] = [];
  for (let value = 0; value <= maxMinutes + 1e-9; value += step) ticks.push(value);
  return ticks;
}

/** Restores a stored selection, keeping only metrics that have data; falls back to the default. */
export function resolveSelection(raw: string | null | undefined, available: ReadonlyArray<OverlayMetric>): OverlayMetric[] {
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  const fromStore = Array.isArray(parsed) ? OVERLAY_METRICS.filter((metric) => parsed.includes(metric) && available.includes(metric)) : [];
  if (fromStore.length > 0) return fromStore;
  const fallback = DEFAULT_OVERLAY_SELECTION.filter((metric) => available.includes(metric));
  if (fallback.length > 0) return [...fallback];
  return available.length > 0 ? [available[0]] : [];
}

// ---------------------------------------------------------------------------------------------
// Route map helpers
// ---------------------------------------------------------------------------------------------

export type RouteColorMode = 'pace' | 'hr' | 'plain';

export interface RouteSample {
  lat: number;
  lon: number;
  /** Index into the original stream points. */
  index: number;
  pace: number | null;
  hr: number | null;
  /** Metres above sea level, when the watch recorded it. */
  elevation?: number | null;
}

/** GPS samples with the pace / heart rate at each, thinned. Empty without GPS. */
export function extractRouteSamples(stream: Pick<WorkoutStreamDto, 'hasGps' | 'points'> | null | undefined, max = 600): RouteSample[] {
  if (!stream || !stream.hasGps) return [];
  const samples: RouteSample[] = [];
  stream.points.forEach((point, index) => {
    if (!finite(point.lat) || !finite(point.lon)) return;
    if (Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180) return;
    if (point.lat === 0 && point.lon === 0) return;
    samples.push({ lat: point.lat, lon: point.lon, index, pace: pickOverlayValue(point, 'pace'), hr: pickOverlayValue(point, 'hr'), elevation: pickOverlayValue(point, 'elevation') });
  });
  return samples.length >= 2 ? thin(samples, max) : [];
}

/** Position of a scrubbed stream point on the map; falls back to the nearest sample by index. */
export function sampleForPointIndex(samples: ReadonlyArray<RouteSample>, pointIndex: number | null): RouteSample | null {
  if (pointIndex === null || samples.length === 0) return null;
  return samples[nearestIndex(samples.map((sample) => sample.index), pointIndex)];
}

function haversineMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing from a to b in degrees [0, 360). */
export function bearingDegrees(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

/** Camera bearing aligned with the route's main direction: start towards the farthest point. */
export function mainBearing(route: ReadonlyArray<{ lat: number; lon: number }>): number {
  if (route.length < 2) return 0;
  const start = route[0];
  let far = route[1];
  let best = -1;
  for (const point of route) {
    const distance = haversineMeters(start, point);
    if (distance > best) {
      best = distance;
      far = point;
    }
  }
  return best > 0 ? Math.round(bearingDegrees(start, far)) : 0;
}

/** Metres climbed per kilometre along the samples (ignoring sub-2 m noise); 0 without elevation. */
export function climbPerKm(samples: ReadonlyArray<RouteSample>): number {
  let distance = 0;
  let climb = 0;
  let base: number | null = null;
  for (let i = 0; i < samples.length; i += 1) {
    if (i > 0) distance += haversineMeters(samples[i - 1], samples[i]);
    const elevation = samples[i].elevation;
    if (elevation === null || elevation === undefined || !Number.isFinite(elevation)) continue;
    if (base === null) base = elevation;
    else if (elevation - base >= 2) {
      climb += elevation - base;
      base = elevation;
    } else if (elevation < base) base = elevation;
  }
  return distance > 0 ? climb / (distance / 1000) : 0;
}

/** Runs that climb at least this much per km open the map in relief mode. */
export const HILLY_CLIMB_PER_KM = 15;

export function routeBounds(route: ReadonlyArray<{ lat: number; lon: number }>): [[number, number], [number, number]] {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const point of route) {
    minLon = Math.min(minLon, point.lon);
    maxLon = Math.max(maxLon, point.lon);
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
  }
  return [[minLon, minLat], [maxLon, maxLat]];
}

// Slow/low -> fast/high ramps (hex stops). Pace as on Garmin Connect (owner 2026-12-22): plain, not glowing —
// blue (slow) -> green -> yellow -> orange -> red (fast).
export const PACE_RAMP = ['#2f6fd6', '#3aa655', '#f2cc2e', '#f28a1e', '#d93a2b'];
const HR_RAMP = ['#60a5fa', '#a98bff', '#f87171'];
export const ROUTE_PLAIN_COLOR = '#a98bff';

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Color along a ramp for t in [0, 1]. */
export function rampColor(ramp: ReadonlyArray<string>, t: number): string {
  const clamped = Math.min(1, Math.max(0, t));
  const scaled = clamped * (ramp.length - 1);
  const lower = Math.min(ramp.length - 2, Math.floor(scaled));
  const frac = scaled - lower;
  const a = hexToRgb(ramp[lower]);
  const b = hexToRgb(ramp[lower + 1]);
  const channel = (i: number) => Math.round(a[i] + (b[i] - a[i]) * frac);
  return `rgb(${channel(0)},${channel(1)},${channel(2)})`;
}

export function routeRamp(mode: RouteColorMode): ReadonlyArray<string> {
  return mode === 'pace' ? PACE_RAMP : HR_RAMP;
}

function percentile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * q)))];
}

export interface RouteLegend {
  /** Value at the "low" end of the ramp (slowest pace / lowest HR). */
  low: number;
  high: number;
}

function modeValues(samples: ReadonlyArray<RouteSample>, mode: RouteColorMode): Array<number | null> {
  return samples.map((sample) => (mode === 'pace' ? sample.pace : mode === 'hr' ? sample.hr : null));
}

/** Legend range (5th..95th percentile) or null when the mode has too little data. */
export function routeLegend(samples: ReadonlyArray<RouteSample>, mode: RouteColorMode): RouteLegend | null {
  if (mode === 'plain') return null;
  const values = modeValues(samples, mode).filter((value): value is number => value !== null);
  if (values.length < 2) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const low = percentile(sorted, 0.05);
  const high = percentile(sorted, 0.95);
  return high - low < 1 ? null : { low, high };
}

/**
 * MapLibre `line-gradient` expression colouring the route by pace or heart rate.
 * Stops follow the cumulative distance fraction (line-progress); gaps in data reuse the last colour.
 * Returns null when the mode has no usable data.
 */
export function buildLineGradient(samples: ReadonlyArray<RouteSample>, mode: RouteColorMode, maxStops = 80): unknown[] | null {
  const legend = routeLegend(samples, mode);
  if (!legend || samples.length < 2) return null;
  const cumulative: number[] = [0];
  for (let i = 1; i < samples.length; i += 1) cumulative.push(cumulative[i - 1] + haversineMeters(samples[i - 1], samples[i]));
  const total = cumulative[cumulative.length - 1];
  if (!(total > 0)) return null;
  const values = modeValues(samples, mode);
  const ramp = routeRamp(mode);
  // Pace: faster (smaller) = more lilac. HR: higher = redder.
  const toT = (value: number) => (mode === 'pace' ? (legend.high - value) / (legend.high - legend.low) : (value - legend.low) / (legend.high - legend.low));
  let lastColor = rampColor(ramp, 0.5);
  const stops: Array<[number, string]> = [];
  samples.forEach((_, i) => {
    const value = values[i];
    if (value !== null) lastColor = rampColor(ramp, toT(value));
    stops.push([cumulative[i] / total, lastColor]);
  });
  const thinned = thin(stops, maxStops);
  const expression: unknown[] = ['interpolate', ['linear'], ['line-progress']];
  let previous = -1;
  thinned.forEach(([progress, color], i) => {
    // Stops must be strictly increasing.
    const p = i === 0 ? 0 : i === thinned.length - 1 ? 1 : progress;
    if (p <= previous) return;
    expression.push(p, color);
    previous = p;
  });
  return expression;
}

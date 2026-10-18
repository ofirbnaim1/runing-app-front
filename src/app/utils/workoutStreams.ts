// B11: pure helpers for the workout streams (route map, charts, splits, time in zones).
// No React and no DOM, so they run under `node --test`.
import { ltr, t } from '../i18n/i18n.ts';
import type { WorkoutKmSplitDto, WorkoutStreamDto, WorkoutStreamPointDto } from '../api/contracts.ts';

export type StreamMetric = 'pace' | 'hr' | 'elevation';

export interface ChartPoint {
  /** Distance in km. */
  x: number;
  y: number;
}

export interface ChartSeries {
  metric: StreamMetric;
  points: ChartPoint[];
  /** Axis unit shown next to the y labels. */
  unit: string;
  minY: number;
  maxY: number;
  maxX: number;
}

const MAX_CHART_POINTS = 240;

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** m:ss for a pace in seconds per km, "—" when unknown. */
export function formatStreamPace(secondsPerKm: number | null | undefined): string {
  if (!finite(secondsPerKm) || secondsPerKm <= 0) return '—';
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** m:ss or h:mm:ss. */
export function formatSplitTime(totalSeconds: number | null | undefined): string {
  if (!finite(totalSeconds) || totalSeconds < 0) return '—';
  const total = Math.round(totalSeconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}

/** "1", "2", ... and "3.3" for a partial last split. */
export function formatSplitLabel(split: WorkoutKmSplitDto): string {
  if (split.distanceMeters >= 995) return String(split.km);
  const km = (split.km - 1) + split.distanceMeters / 1000;
  return km.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function pick(point: WorkoutStreamPointDto, metric: StreamMetric): number | null {
  const value = metric === 'pace' ? point.pace : metric === 'hr' ? point.hr : point.alt;
  if (!finite(value)) return null;
  if ((metric === 'pace' || metric === 'hr') && value <= 0) return null;
  return value;
}

/** Evenly thins a list to at most `max` entries, keeping the first and last. */
export function thin<T>(items: T[], max: number): T[] {
  if (max < 2 || items.length <= max) return items;
  const out: T[] = [];
  const step = (items.length - 1) / (max - 1);
  for (let index = 0; index < max; index += 1) out.push(items[Math.round(index * step)]);
  return out;
}

/** Chart data over distance for one metric, or null when fewer than two samples carry it. */
export function buildChartSeries(points: WorkoutStreamPointDto[], metric: StreamMetric): ChartSeries | null {
  const usable: ChartPoint[] = [];
  for (const point of points) {
    const y = pick(point, metric);
    if (y === null || !finite(point.d) || point.d < 0) continue;
    usable.push({ x: point.d / 1000, y });
  }
  if (usable.length < 2) return null;
  const sampled = thin(usable, MAX_CHART_POINTS);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of sampled) {
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const maxX = sampled[sampled.length - 1].x;
  if (maxX <= 0) return null;
  // Pace outliers (a standing sample) would flatten the line: trim to the 2..98 percentile band.
  if (metric === 'pace') {
    const sorted = sampled.map((point) => point.y).sort((a, b) => a - b);
    minY = sorted[Math.floor((sorted.length - 1) * 0.02)];
    maxY = sorted[Math.ceil((sorted.length - 1) * 0.98)];
  }
  if (maxY - minY < 1) {
    minY -= 1;
    maxY += 1;
  }
  return { metric, points: sampled, unit: metric === 'pace' ? 'min/km' : metric === 'hr' ? 'bpm' : 'm', minY, maxY, maxX };
}

/** Which charts have data, in display order. */
export function availableMetrics(points: WorkoutStreamPointDto[]): StreamMetric[] {
  return (['pace', 'hr', 'elevation'] as const).filter((metric) => buildChartSeries(points, metric) !== null);
}

/** SVG path for a series inside a width x height box (pace is inverted: faster = higher). */
export function chartPath(series: ChartSeries, width: number, height: number): string {
  const span = series.maxY - series.minY || 1;
  return series.points
    .map((point, index) => {
      const x = (point.x / series.maxX) * width;
      const ratio = Math.min(1, Math.max(0, (point.y - series.minY) / span));
      const y = series.metric === 'pace' ? ratio * height : (1 - ratio) * height;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

/** Three y-axis tick labels (top, middle, bottom) as the reader sees them. */
export function chartYTicks(series: ChartSeries): string[] {
  const format = (value: number) => (series.metric === 'pace' ? formatStreamPace(value) : String(Math.round(value)));
  const mid = (series.minY + series.maxY) / 2;
  return series.metric === 'pace'
    ? [format(series.minY), format(mid), format(series.maxY)]
    : [format(series.maxY), format(mid), format(series.minY)];
}

/** x-axis tick values in km (0, then a readable step up to the end). */
export function chartXTicks(maxKm: number): number[] {
  if (!(maxKm > 0)) return [0];
  const steps = [0.5, 1, 2, 5, 10];
  const step = steps.find((candidate) => maxKm / candidate <= 5) ?? 10;
  const ticks: number[] = [];
  for (let value = 0; value <= maxKm + 1e-9; value += step) ticks.push(Number(value.toFixed(2)));
  return ticks;
}

export interface LatLon {
  lat: number;
  lon: number;
}

/** GPS track for the map, thinned. Empty when the run has no GPS. */
export function extractRoute(stream: Pick<WorkoutStreamDto, 'hasGps' | 'points'> | null | undefined, max = 600): LatLon[] {
  if (!stream || !stream.hasGps) return [];
  const route: LatLon[] = [];
  for (const point of stream.points) {
    if (!finite(point.lat) || !finite(point.lon)) continue;
    if (Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180) continue;
    if (point.lat === 0 && point.lon === 0) continue;
    route.push({ lat: point.lat, lon: point.lon });
  }
  return route.length >= 2 ? thin(route, max) : [];
}

/** Zone seconds as minutes for the HrZoneBar; null when the run has no zone data. */
export function zoneSecondsToMinutes(zoneSeconds: ReadonlyArray<number | null | undefined> | null | undefined): number[] | null {
  if (!zoneSeconds || zoneSeconds.length === 0) return null;
  const minutes = Array.from({ length: 5 }, (_, index) => {
    const value = zoneSeconds[index];
    return finite(value) && value > 0 ? value / 60 : 0;
  });
  return minutes.some((value) => value > 0) ? minutes : null;
}

/** "110-125 bpm" for a zone, "" when the bounds are missing. */
export function formatZoneRange(stream: Pick<WorkoutStreamDto, 'zones'>, zone: number): string {
  const bound = stream.zones?.find((entry) => entry.zone === zone);
  if (!bound || !finite(bound.lowBpm) || !finite(bound.highBpm)) return '';
  return `${ltr(`${bound.lowBpm}-${bound.highBpm}`)} ${t('bpm')}`;
}

/** A stream is worth showing when it has samples or splits. */
export function hasStreamContent(stream: WorkoutStreamDto | null | undefined): stream is WorkoutStreamDto {
  return Boolean(stream && stream.hasStream && (stream.points.length > 1 || stream.splits.length > 0));
}

/** Splits table rows; the fastest full km is flagged. */
export function buildSplitRows(splits: WorkoutKmSplitDto[]) {
  let fastest: number | null = null;
  for (const split of splits) {
    if (split.distanceMeters < 995 || !finite(split.paceSecondsPerKm)) continue;
    if (fastest === null || split.paceSecondsPerKm < fastest) fastest = split.paceSecondsPerKm;
  }
  return splits.map((split) => ({
    key: split.km,
    label: formatSplitLabel(split),
    time: formatSplitTime(split.timeSeconds),
    pace: formatStreamPace(split.paceSecondsPerKm),
    hr: finite(split.avgHr) && split.avgHr > 0 ? String(Math.round(split.avgHr)) : '—',
    elevation: finite(split.elevationGainMeters) ? `${Math.round(split.elevationGainMeters) < 0 ? '−' : '+'}${Math.abs(Math.round(split.elevationGainMeters))}` : '—',
    fastest: fastest !== null && split.distanceMeters >= 995 && split.paceSecondsPerKm === fastest,
  }));
}

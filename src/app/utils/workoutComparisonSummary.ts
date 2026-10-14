// Pure helpers for the Glass workout comparison: series colours, the metric table with a "best" column,
// the quick verdict and the per-lap pace / HR series. Everything is derived from the comparison response;
// a metric without data gives null, never a made-up number.
import type { WorkoutComparisonItemDto, WorkoutComparisonResponseDto } from '../api/contracts';

/**
 * Series colours in fixed order (validated for CVD separation on the Glass graphite surface:
 * orchid, amber, indigo, coral, teal). Series 6–8 reuse the order with a dashed line so they stay
 * distinguishable without inventing new hues.
 */
export const COMPARE_SERIES_COLORS = ['#E58BFF', '#F5C76B', '#7C83FF', '#FF7A5C', '#5FD4C4'] as const;

export function getCompareSeriesStyle(index: number) {
  const safeIndex = Math.max(0, index);
  return {
    color: COMPARE_SERIES_COLORS[safeIndex % COMPARE_SERIES_COLORS.length],
    dashed: safeIndex >= COMPARE_SERIES_COLORS.length,
  };
}

type ItemLike = Pick<WorkoutComparisonItemDto, 'activityId' | 'workoutName' | 'activityDate' | 'date' | 'totalDistanceKm' | 'totalTimeSeconds' | 'avgHr' | 'avgPace'> & {
  localDate?: string | null;
  complianceScore?: number | null;
};

function positive(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function parsePace(value: string | null | undefined) {
  const match = (value || '').trim().match(/^(\d{1,2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** Average pace in s/km from distance and time, else from the pace text. */
export function getItemPaceSeconds(item: ItemLike) {
  if (positive(item.totalDistanceKm) && positive(item.totalTimeSeconds)) {
    return Math.round(item.totalTimeSeconds / item.totalDistanceKm);
  }
  return parsePace(item.avgPace);
}

/** Short date label of a run ("Oct 14"), from its local day when known. */
export function getItemShortDate(item: ItemLike) {
  const match = (item.localDate || item.activityDate || item.date || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** Series label: the date, or "name · date" when two selected runs share a date. */
export function buildSeriesLabels(items: ReadonlyArray<ItemLike>) {
  const dates = items.map(getItemShortDate);
  return items.map((item, index) => {
    const date = dates[index];
    const duplicate = !date || dates.filter((candidate) => candidate === date).length > 1;
    const name = (item.workoutName || 'Run').trim();
    return duplicate ? [name, date].filter(Boolean).join(' · ') : date;
  });
}

function formatClock(seconds: number) {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function formatTime(seconds: number) {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${minutes}:${String(secs).padStart(2, '0')}`;
}

export type CompareMetricCell = { activityId: string; value: number | null; display: string };

export type CompareMetricRow = {
  key: 'distance' | 'duration' | 'pace' | 'hr' | 'compliance';
  label: string;
  cells: CompareMetricCell[];
  /** Winner of the row, null when the row has no "better" direction, too little data, or a tie. */
  best: { activityId: string; label: string } | null;
};

function pickBest(cells: CompareMetricCell[], direction: 'min' | 'max') {
  const valued = cells.filter((cell): cell is CompareMetricCell & { value: number } => cell.value !== null);
  if (valued.length < 2) return null;
  const target = direction === 'min' ? Math.min(...valued.map((cell) => cell.value)) : Math.max(...valued.map((cell) => cell.value));
  const winners = valued.filter((cell) => cell.value === target);
  return winners.length === 1 ? winners[0].activityId : null;
}

export function buildCompareMetricRows(items: ReadonlyArray<ItemLike>): CompareMetricRow[] {
  const labels = buildSeriesLabels(items);
  const labelFor = (activityId: string | null) => (activityId ? labels[items.findIndex((item) => item.activityId === activityId)] ?? '' : '');
  const withBest = (row: Omit<CompareMetricRow, 'best'>, direction: 'min' | 'max' | null): CompareMetricRow => {
    const winner = direction ? pickBest(row.cells, direction) : null;
    return { ...row, best: winner ? { activityId: winner, label: labelFor(winner) } : null };
  };

  const rows: CompareMetricRow[] = [
    withBest({
      key: 'distance',
      label: 'Distance',
      cells: items.map((item) => ({
        activityId: item.activityId,
        value: positive(item.totalDistanceKm) ? item.totalDistanceKm : null,
        display: positive(item.totalDistanceKm) ? `${item.totalDistanceKm.toFixed(2)} km` : '—',
      })),
    }, null),
    withBest({
      key: 'duration',
      label: 'Time',
      cells: items.map((item) => ({
        activityId: item.activityId,
        value: positive(item.totalTimeSeconds) ? item.totalTimeSeconds : null,
        display: positive(item.totalTimeSeconds) ? formatTime(item.totalTimeSeconds) : '—',
      })),
    }, null),
    withBest({
      key: 'pace',
      label: 'Avg pace',
      cells: items.map((item) => {
        const pace = getItemPaceSeconds(item);
        return { activityId: item.activityId, value: pace, display: pace ? `${formatClock(pace)} /km` : '—' };
      }),
    }, 'min'),
    withBest({
      key: 'hr',
      label: 'Avg heart rate',
      cells: items.map((item) => ({
        activityId: item.activityId,
        value: positive(item.avgHr) ? item.avgHr : null,
        display: positive(item.avgHr) ? `${Math.round(item.avgHr)} bpm` : '—',
      })),
    }, 'min'),
  ];

  if (items.some((item) => typeof item.complianceScore === 'number')) {
    rows.push(withBest({
      key: 'compliance',
      label: 'Compliance',
      cells: items.map((item) => {
        const value = typeof item.complianceScore === 'number' && Number.isFinite(item.complianceScore) ? Math.round(item.complianceScore * 100) : null;
        return { activityId: item.activityId, value, display: value !== null ? `${value}%` : '—' };
      }),
    }, 'max'));
  }

  return rows;
}

export type CompareVerdict = {
  headline: string;
  /** Fastest minus slowest pace in s/km (negative or 0). */
  paceDeltaSeconds: number;
  /** Fastest run's avg HR minus the slowest run's; null without both. */
  hrDelta: number | null;
  fastestId: string;
  slowestId: string;
};

/** Fastest vs slowest average pace among the selection; null with fewer than two paces or a tie. */
export function buildCompareVerdict(items: ReadonlyArray<ItemLike>): CompareVerdict | null {
  const labels = buildSeriesLabels(items);
  const paced = items
    .map((item, index) => ({ item, label: labels[index], pace: getItemPaceSeconds(item) }))
    .filter((entry): entry is { item: ItemLike; label: string; pace: number } => entry.pace !== null);
  if (paced.length < 2) return null;

  const fastest = paced.reduce((best, entry) => (entry.pace < best.pace ? entry : best));
  const slowest = paced.reduce((worst, entry) => (entry.pace > worst.pace ? entry : worst));
  const paceDelta = fastest.pace - slowest.pace;
  if (paceDelta === 0) return null;

  const hrDelta = positive(fastest.item.avgHr) && positive(slowest.item.avgHr) ? Math.round(fastest.item.avgHr - slowest.item.avgHr) : null;
  let hrText = '';
  if (hrDelta !== null) {
    hrText = hrDelta === 0 ? ' at the same average HR' : ` at ${Math.abs(hrDelta)} bpm ${hrDelta < 0 ? 'lower' : 'higher'} average HR`;
  }

  return {
    headline: `${fastest.label} was ${Math.abs(paceDelta)} s/km faster than ${slowest.label}${hrText}.`,
    paceDeltaSeconds: paceDelta,
    hrDelta,
    fastestId: fastest.item.activityId,
    slowestId: slowest.item.activityId,
  };
}

export type LapSeriesPoint = {
  label: string;
  values: Record<string, { paceSeconds: number | null; hr: number | null }>;
};

/** Per-segment pace and HR for every compared run: planned-step splits when present, else laps. */
export function buildLapSeries(comparison: Pick<WorkoutComparisonResponseDto, 'splitSeries' | 'lapSeries'>): LapSeriesPoint[] {
  const splitSeries = comparison.splitSeries ?? [];
  if (splitSeries.length > 0) {
    return splitSeries.map((point, index) => ({
      label: point.label?.trim() || `${index + 1}`,
      values: Object.fromEntries(point.values.map((value) => [value.activityId, {
        paceSeconds: positive(value.paceSeconds)
          ? value.paceSeconds
          : positive(value.actualDistanceKm) && positive(value.actualTimeSeconds) ? Math.round(value.actualTimeSeconds / value.actualDistanceKm) : null,
        hr: positive(value.avgHr) ? value.avgHr : null,
      }])),
    }));
  }

  return (comparison.lapSeries ?? []).map((point) => ({
    label: `Lap ${point.lapIndex + 1}`,
    values: Object.fromEntries(point.values.map((value) => [value.activityId, {
      paceSeconds: positive(value.distanceKm) && positive(value.timeSeconds) ? Math.round(value.timeSeconds / value.distanceKm) : null,
      hr: positive(value.avgHr) ? value.avgHr : null,
    }])),
  }));
}

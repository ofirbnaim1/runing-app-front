// Pure helpers for the Glass workout comparison: the metric table with a "best" column, the quick verdict
// and the per-lap pace / HR series. Everything is derived from the comparison response; a metric without
// data gives null, never a made-up number. Series colours live in compareColors.ts.
import type { WorkoutComparisonItemDto, WorkoutComparisonResponseDto } from '../api/contracts';
import { getLocale, t, tk } from '../i18n/i18n.ts';

type ItemLike = Pick<WorkoutComparisonItemDto, 'activityId' | 'workoutName' | 'activityDate' | 'date' | 'totalDistanceKm' | 'totalTimeSeconds' | 'avgHr' | 'avgPace'> & {
  localDate?: string | null;
  complianceScore?: number | null;
  /** Average cadence in steps per minute, when the backend sends it. */
  avgCadence?: number | null;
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
  return new Intl.DateTimeFormat(getLocale(), { month: 'short', day: 'numeric' }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** Series label: the date, or "name · date" when two selected runs share a date. */
export function buildSeriesLabels(items: ReadonlyArray<ItemLike>) {
  const dates = items.map(getItemShortDate);
  return items.map((item, index) => {
    const date = dates[index];
    const duplicate = !date || dates.filter((candidate) => candidate === date).length > 1;
    const name = (item.workoutName || t('Run')).trim();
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

/** `display` carries the unit ('5:14 /km'); `short` is the bare number for the compact table. */
export type CompareMetricCell = { activityId: string; value: number | null; display: string; short: string };

export type CompareMetricRow = {
  key: 'distance' | 'duration' | 'pace' | 'hr' | 'cadence' | 'compliance';
  label: string;
  /** The unit shown once under the label in the compact table; '' when the numbers carry their own. */
  unit: string;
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
      label: t('Distance'),
      unit: t('km'),
      cells: items.map((item) => ({
        activityId: item.activityId,
        value: positive(item.totalDistanceKm) ? item.totalDistanceKm : null,
        display: positive(item.totalDistanceKm) ? `${item.totalDistanceKm.toFixed(2)} ${t('km')}` : '—',
        short: positive(item.totalDistanceKm) ? item.totalDistanceKm.toFixed(2) : '—',
      })),
    }, null),
    withBest({
      key: 'duration',
      label: t('Duration'),
      unit: '',
      cells: items.map((item) => ({
        activityId: item.activityId,
        value: positive(item.totalTimeSeconds) ? item.totalTimeSeconds : null,
        display: positive(item.totalTimeSeconds) ? formatTime(item.totalTimeSeconds) : '—',
        short: positive(item.totalTimeSeconds) ? formatTime(item.totalTimeSeconds) : '—',
      })),
    }, null),
    withBest({
      key: 'pace',
      label: t('Avg pace'),
      unit: t('/km'),
      cells: items.map((item) => {
        const pace = getItemPaceSeconds(item);
        return { activityId: item.activityId, value: pace, display: pace ? `${formatClock(pace)} ${t('/km')}` : '—', short: pace ? formatClock(pace) : '—' };
      }),
    }, 'min'),
    withBest({
      key: 'hr',
      label: t('Avg heart rate'),
      unit: t('bpm'),
      cells: items.map((item) => ({
        activityId: item.activityId,
        value: positive(item.avgHr) ? item.avgHr : null,
        display: positive(item.avgHr) ? `${Math.round(item.avgHr)} ${t('bpm')}` : '—',
        short: positive(item.avgHr) ? String(Math.round(item.avgHr)) : '—',
      })),
    }, 'min'),
  ];

  if (items.some((item) => positive(item.avgCadence))) {
    rows.push(withBest({
      key: 'cadence',
      label: t('Cadence'),
      unit: t('spm'),
      cells: items.map((item) => ({
        activityId: item.activityId,
        value: positive(item.avgCadence) ? item.avgCadence : null,
        display: positive(item.avgCadence) ? `${Math.round(item.avgCadence)} ${t('spm')}` : '—',
        short: positive(item.avgCadence) ? String(Math.round(item.avgCadence)) : '—',
      })),
    }, null));
  }

  if (items.some((item) => typeof item.complianceScore === 'number')) {
    rows.push(withBest({
      key: 'compliance',
      label: t('Compliance'),
      unit: '',
      cells: items.map((item) => {
        const value = typeof item.complianceScore === 'number' && Number.isFinite(item.complianceScore) ? Math.round(item.complianceScore * 100) : null;
        return { activityId: item.activityId, value, display: value !== null ? `${value}%` : '—', short: value !== null ? `${value}%` : '—' };
      }),
    }, 'max'));
  }

  return rows;
}

export type DeltaTone = 'better' | 'worse' | 'neutral';

export type CompareDelta = {
  /** Run minus reference, in the unit of the row (s/km, bpm, km, s, percentage points). */
  value: number;
  /** Signed text with a real minus sign: "−13", "+0.20", "+0:30"; "0" when equal. */
  display: string;
  /** null when the metric has no better direction (distance, duration). */
  tone: DeltaTone | null;
};

export type ReferenceMetricCell = CompareMetricCell & { delta: CompareDelta | null };
export type ReferenceMetricRow = Omit<CompareMetricRow, 'cells'> & { cells: ReferenceMetricCell[] };

/**
 * Which way is better per metric: a lower pace (faster) and a lower heart rate are better, higher
 * compliance is better. Distance and duration describe the workout, so they get no judgement.
 */
export const METRIC_BETTER_DIRECTION: Record<CompareMetricRow['key'], 'lower' | 'higher' | null> = {
  distance: null,
  duration: null,
  pace: 'lower',
  hr: 'lower',
  cadence: null,
  compliance: 'higher',
};

const MINUS = '−';

function signed(value: number, text: string) {
  return value < 0 ? `${MINUS}${text}` : value > 0 ? `+${text}` : text;
}

function formatDeltaValue(key: CompareMetricRow['key'], value: number) {
  const abs = Math.abs(value);
  switch (key) {
    case 'distance':
      return abs.toFixed(2);
    case 'duration':
      return formatTime(abs);
    default:
      return String(Math.round(abs));
  }
}

function deltaTone(key: CompareMetricRow['key'], value: number): DeltaTone | null {
  const direction = METRIC_BETTER_DIRECTION[key];
  if (!direction) return null;
  if (value === 0) return 'neutral';
  return (direction === 'lower') === (value < 0) ? 'better' : 'worse';
}

/** One metric difference (run minus reference); null when either side has no value. */
export function buildMetricDelta(key: CompareMetricRow['key'], runValue: number | null, referenceValue: number | null): CompareDelta | null {
  if (runValue === null || referenceValue === null) return null;
  const raw = key === 'distance' ? Math.round((runValue - referenceValue) * 100) / 100 : Math.round(runValue - referenceValue);
  const value = raw === 0 ? 0 : raw;
  return { value, display: signed(value, formatDeltaValue(key, value)), tone: deltaTone(key, value) };
}

/** The metric rows with, for every run except the reference, its difference from the reference run. */
export function buildReferenceMetricRows(rows: ReadonlyArray<CompareMetricRow>, referenceId: string | null): ReferenceMetricRow[] {
  return rows.map((row) => {
    const reference = referenceId ? row.cells.find((cell) => cell.activityId === referenceId) : undefined;
    return {
      ...row,
      cells: row.cells.map((cell) => ({
        ...cell,
        delta: reference && cell.activityId !== referenceId ? buildMetricDelta(row.key, cell.value, reference.value) : null,
      })),
    };
  });
}

/** The reference run: the requested one when it is part of the selection, else the first run. */
export function pickReferenceId(ids: ReadonlyArray<string>, requested: string | null | undefined): string | null {
  if (requested && ids.includes(requested)) return requested;
  return ids[0] ?? null;
}

/** Day and month of a run as "07.09", from its local day when known. */
export function getItemDayMonth(item: ItemLike) {
  const match = (item.localDate || item.activityDate || item.date || '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return match ? `${match[2]}.${match[1]}` : '';
}

export type ReferenceDiffBar = {
  activityId: string;
  /** Reference pace minus the run's pace in s/km: positive = faster than the reference. null without both paces. */
  seconds: number | null;
  paceSeconds: number | null;
};

export type ReferenceDiffPoint = {
  label: string;
  referencePaceSeconds: number | null;
  /** One bar per run except the reference, in the order of `runIds`. */
  bars: ReferenceDiffBar[];
};

/** Seconds per km faster (+) or slower (−) than the reference, per step or lap. */
export function buildReferenceDifferences(
  points: ReadonlyArray<LapSeriesPoint>,
  referenceId: string,
  runIds: ReadonlyArray<string>,
): ReferenceDiffPoint[] {
  return points.map((point) => {
    const referencePace = point.values[referenceId]?.paceSeconds ?? null;
    return {
      label: point.label,
      referencePaceSeconds: referencePace,
      bars: runIds
        .filter((id) => id !== referenceId)
        .map((id) => {
          const pace = point.values[id]?.paceSeconds ?? null;
          return {
            activityId: id,
            paceSeconds: pace,
            seconds: referencePace !== null && pace !== null ? Math.round(referencePace - pace) : null,
          };
        }),
    };
  });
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
    label: t('Lap {number}', { number: point.lapIndex + 1 }),
    values: Object.fromEntries(point.values.map((value) => [value.activityId, {
      paceSeconds: positive(value.distanceKm) && positive(value.timeSeconds) ? Math.round(value.timeSeconds / value.distanceKm) : null,
      hr: positive(value.avgHr) ? value.avgHr : null,
    }])),
  }));
}

export type ComparisonStructure = {
  /** True when the runs line up step by step (planned runs) or lap by lap (runs without a plan). */
  comparable: boolean;
  /** Short note for the user when they don't; null when they do. */
  message: string | null;
};

export const MIXED_STRUCTURE_MESSAGE = tk('Only some of these runs follow a planned workout, so only totals are compared.');
export const DIFFERENT_STRUCTURE_MESSAGE = tk('These runs have different structures, so only totals are compared.');

/** The kind of a planned step, with the work-step synonyms (active, interval, main) folded into "run". */
export function normalizeStepIntensity(value: string | null | undefined) {
  const intensity = (value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  return intensity === 'active' || intensity === 'interval' || intensity === 'main' || intensity === 'run' ? 'run' : intensity;
}

/**
 * Whether the selected runs can be compared segment by segment. The backend's comparisonMode says
 * `mixed` when only some runs have planned steps; it does not check that planned runs share a
 * structure, so the step series is checked too: every run needs a step at every position, with the
 * same kind of step (warm-up, run, recovery…). Runs without any plan (`actual_only`) compare lap by lap.
 */
export function describeComparisonStructure(
  comparison: Pick<WorkoutComparisonResponseDto, 'comparisonMode' | 'items' | 'stepSeries'>,
): ComparisonStructure {
  const itemCount = comparison.items?.length ?? 0;
  if (itemCount < 2) return { comparable: true, message: null };

  if ((comparison.comparisonMode || '').trim().toLowerCase() === 'mixed') {
    return { comparable: false, message: t(MIXED_STRUCTURE_MESSAGE) };
  }

  const sameStructure = (comparison.stepSeries ?? []).every((point) => {
    const values = point.values ?? [];
    if (values.length < itemCount || values.some((value) => !value.hasStep)) return false;
    return new Set(values.map((value) => normalizeStepIntensity(value.intensity))).size <= 1;
  });

  return sameStructure ? { comparable: true, message: null } : { comparable: false, message: t(DIFFERENT_STRUCTURE_MESSAGE) };
}

/** The rows of the short reference table, in reading order: pace, heart rate, cadence, time. */
export const SUMMARY_ROW_KEYS: ReadonlyArray<CompareMetricRow['key']> = ['pace', 'hr', 'cadence', 'duration'];

export function selectSummaryRows<T extends { key: CompareMetricRow['key'] }>(rows: ReadonlyArray<T>): T[] {
  return SUMMARY_ROW_KEYS.map((key) => rows.find((row) => row.key === key)).filter((row): row is T => Boolean(row));
}

export type ReferenceSentence = { activityId: string; label: string; text: string };

/**
 * One plain sentence per run except the reference: how its pace and heart rate differ from the reference
 * run, e.g. "מהירה ב-6 שנ׳ לק"מ מהריצה של 08.10, בדופק נמוך ב-3". Nothing is made up: a missing pace or
 * heart rate leaves that half out, and a run with neither gets no sentence.
 */
export function buildReferenceSentences(
  rows: ReadonlyArray<ReferenceMetricRow>,
  referenceId: string | null,
  referenceDate: string,
  labels: Record<string, string> = {},
): ReferenceSentence[] {
  if (!referenceId) return [];
  const paceRow = rows.find((row) => row.key === 'pace');
  const hrRow = rows.find((row) => row.key === 'hr');
  const ids = (paceRow ?? hrRow)?.cells.map((cell) => cell.activityId) ?? [];
  const sentences: ReferenceSentence[] = [];

  for (const id of ids) {
    if (id === referenceId) continue;
    const pace = paceRow?.cells.find((cell) => cell.activityId === id)?.delta ?? null;
    const hr = hrRow?.cells.find((cell) => cell.activityId === id)?.delta ?? null;
    const date = referenceDate;
    const withDate = Boolean(referenceDate);
    let text = '';

    if (pace) {
      const secs = Math.abs(pace.value);
      const base = pace.value === 0
        ? (withDate ? t('At the same pace as the run of {date}', { date }) : t('At the same pace as the reference run'))
        : pace.value < 0
          ? (withDate ? t('Faster by {seconds} sec per km than the run of {date}', { seconds: secs, date }) : t('Faster by {seconds} sec per km than the reference run', { seconds: secs }))
          : (withDate ? t('Slower by {seconds} sec per km than the run of {date}', { seconds: secs, date }) : t('Slower by {seconds} sec per km than the reference run', { seconds: secs }));
      text = base;
      if (hr) {
        text += hr.value === 0
          ? `, ${t('at the same heart rate')}`
          : hr.value < 0
            ? `, ${t('at a heart rate lower by {bpm}', { bpm: Math.abs(hr.value) })}`
            : `, ${t('at a heart rate higher by {bpm}', { bpm: Math.abs(hr.value) })}`;
      }
    } else if (hr) {
      text = hr.value === 0
        ? (withDate ? t('At the same heart rate as the run of {date}', { date }) : t('At the same heart rate as the reference run'))
        : hr.value < 0
          ? (withDate ? t('At a heart rate lower by {bpm} than the run of {date}', { bpm: Math.abs(hr.value), date }) : t('At a heart rate lower by {bpm} than the reference run', { bpm: Math.abs(hr.value) }))
          : (withDate ? t('At a heart rate higher by {bpm} than the run of {date}', { bpm: Math.abs(hr.value), date }) : t('At a heart rate higher by {bpm} than the reference run', { bpm: Math.abs(hr.value) }));
    }

    if (text) sentences.push({ activityId: id, label: labels[id] ?? '', text: `${text}.` });
  }
  return sentences;
}

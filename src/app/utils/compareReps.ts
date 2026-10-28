// Compare screen (/compare): the rep ladder, the "Did I improve?" verdict, the trend and the rep table, all
// built from the comparison response. The main set is the work reps only (the backend marks each step's role),
// so a longer warm-up or an extra cool-down never makes a run look faster or slower.

import type {
  WorkoutComparisonItemDto,
  WorkoutComparisonResponseDto,
  WorkoutComparisonStepRole,
} from '../api/contracts';
import { ltr, t, tn } from '../i18n/i18n.ts';
import { getItemPaceSeconds } from './workoutComparisonSummary.ts';

export type RepCell = {
  paceSeconds: number | null;
  hr: number | null;
  distanceKm: number | null;
  timeSeconds: number | null;
};

export type RepRowRole = Exclude<WorkoutComparisonStepRole, ''> | 'lap';

export type RepRow = {
  key: string;
  label: string;
  /** The planned length ("1000 מ'", "90s"); empty when unknown. */
  sub: string;
  role: RepRowRole;
  values: Record<string, RepCell>;
};

const positive = (value: number | null | undefined): value is number => value != null && Number.isFinite(value) && value > 0;

/** The run's day for ordering ("2026-10-14"); runs without a date sort as oldest. */
type DatedRun = { localDate?: string | null; activityDate?: string | null; date?: string | null };

function sortDate(item: DatedRun) {
  return (item.localDate || item.activityDate || item.date || '').slice(0, 10);
}

/** "26.10": the one date format on the compare screen (rail, verdict, ladder, table, trend). */
export function dayMonthOf(item: DatedRun) {
  const match = sortDate(item).match(/^\d{4}-(\d{2})-(\d{2})/);
  return match ? `${match[2]}.${match[1]}` : '';
}

/** Newest first; runs on the same day keep their selection order. */
export function orderNewestFirst<T extends DatedRun>(items: ReadonlyArray<T>): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const byDate = sortDate(b.item).localeCompare(sortDate(a.item));
      return byDate !== 0 ? byDate : a.index - b.index;
    })
    .map((entry) => entry.item);
}

/** The reference run: the requested one when it is compared, else the second-newest (the one before the latest). */
export function pickCompareReferenceId(items: ReadonlyArray<WorkoutComparisonItemDto>, requested: string | null) {
  if (requested && items.some((item) => item.activityId === requested)) return requested;
  const ordered = orderNewestFirst(items);
  return (ordered[1] ?? ordered[0])?.activityId ?? null;
}

/** The planned length of a step: "1000 מ'", "1.5 ק"מ", "90s", "5m". Empty when unknown. */
export function formatPlannedLength(meters: number | null | undefined, seconds: number | null | undefined) {
  if (positive(meters)) {
    if (meters >= 1000 && meters % 1000 !== 0) return t('{value} km', { value: ltr(String(Math.round(meters / 100) / 10)) });
    return t('{value} m', { value: ltr(String(Math.round(meters))) });
  }
  if (positive(seconds)) {
    const total = Math.round(seconds);
    if (total < 120 || total % 60 !== 0) return ltr(`${total}s`);
    return ltr(`${total / 60}m`);
  }
  return '';
}

function roleLabel(role: RepRowRole, repIndex: number | null | undefined, fallbackIndex: number) {
  switch (role) {
    case 'warmup':
      return t('Warm-up');
    case 'cooldown':
      return t('Cool-down');
    case 'recovery':
      return t('Recovery');
    case 'strides':
      return 'Strides';
    case 'lap':
      return t('Lap {number}', { number: fallbackIndex });
    default:
      return t('Rep {number}', { number: repIndex ?? fallbackIndex });
  }
}

const EASY_ROLES: ReadonlySet<RepRowRole> = new Set(['warmup', 'recovery', 'cooldown', 'strides']);

/**
 * One row per rep (and, with `includeEasy`, the warm-up, recoveries, strides and cool-down too), with each run's
 * actual values. Planned steps come first; a run without planned steps is compared lap by lap.
 */
export function buildRepRows(comparison: WorkoutComparisonResponseDto, includeEasy: boolean): RepRow[] {
  const splitSeries = comparison.splitSeries ?? [];
  if (splitSeries.length > 0) {
    // An older backend sends no roles: every step is a rep then.
    const hasRoles = splitSeries.some((point) => point.role);
    let workCount = 0;
    return splitSeries.flatMap((point): RepRow[] => {
      const role: RepRowRole = hasRoles ? ((point.role || 'work') as RepRowRole) : 'work';
      if (role === 'work') workCount += 1;
      if (!includeEasy && EASY_ROLES.has(role)) return [];
      const values: Record<string, RepCell> = {};
      point.values.forEach((value) => {
        values[value.activityId] = {
          paceSeconds: positive(value.paceSeconds) ? value.paceSeconds : null,
          hr: positive(value.avgHr) ? value.avgHr : null,
          distanceKm: positive(value.actualDistanceKm) ? value.actualDistanceKm : null,
          timeSeconds: positive(value.actualTimeSeconds) ? value.actualTimeSeconds : null,
        };
      });
      return [{
        key: `step-${point.splitIndex}`,
        label: roleLabel(role, hasRoles ? point.repIndex : workCount, workCount),
        sub: formatPlannedLength(point.plannedMeters, point.plannedSeconds),
        role,
        values,
      }];
    });
  }

  return (comparison.lapSeries ?? []).map((point, index) => {
    const values: Record<string, RepCell> = {};
    point.values.forEach((value) => {
      values[value.activityId] = {
        paceSeconds: positive(value.distanceKm) && positive(value.timeSeconds) ? value.timeSeconds / value.distanceKm : null,
        hr: positive(value.avgHr) ? value.avgHr : null,
        distanceKm: positive(value.distanceKm) ? value.distanceKm : null,
        timeSeconds: positive(value.timeSeconds) ? value.timeSeconds : null,
      };
    });
    return { key: `lap-${point.lapIndex}`, label: roleLabel('lap', null, index + 1), sub: '', role: 'lap' as const, values };
  });
}

/** One run's headline numbers: its main set when it has one, else the whole run. */
export type CompareRunStats = {
  activityId: string;
  date: string;
  paceSeconds: number | null;
  hr: number | null;
  spreadSeconds: number | null;
  rpe: number | null;
  repCount: number;
  isMainSet: boolean;
};

export function buildRunStats(item: WorkoutComparisonItemDto, useMainSet: boolean): CompareRunStats {
  const mainSet = useMainSet ? item.mainSet : null;
  return {
    activityId: item.activityId,
    date: dayMonthOf(item),
    paceSeconds: mainSet && positive(mainSet.paceSeconds) ? mainSet.paceSeconds : getItemPaceSeconds(item),
    hr: mainSet ? (positive(mainSet.avgHr) ? mainSet.avgHr : null) : (positive(item.avgHr) ? item.avgHr : null),
    spreadSeconds: mainSet?.spreadSeconds ?? null,
    rpe: positive(item.athleteRpe) ? item.athleteRpe : null,
    repCount: mainSet?.repCount ?? 0,
    isMainSet: Boolean(mainSet),
  };
}

/** The main set counts only when every compared run has one; otherwise all runs are judged on the whole run. */
export function allHaveMainSet(items: ReadonlyArray<WorkoutComparisonItemDto>) {
  return items.length > 0 && items.every((item) => item.mainSet && positive(item.mainSet.paceSeconds));
}

export type DeltaTone = 'good' | 'bad' | 'same';
export type DeltaKind = 'pace' | 'hr' | 'spread' | 'rpe' | 'time';
export type Delta = { tone: DeltaTone; text: string; value: number };

/** A difference in words, lower is better for every kind ("6s מהר יותר", "נמוך ב-3"). */
export function describeDelta(diff: number, kind: DeltaKind): Delta {
  const threshold = kind === 'spread' ? 0.9 : 0.5;
  if (!Number.isFinite(diff) || Math.abs(diff) < threshold) return { tone: 'same', text: t('Same as the reference'), value: 0 };
  const value = Math.round(Math.abs(diff));
  const lower = diff < 0;
  const tone: DeltaTone = lower ? 'good' : 'bad';
  const shown = ltr(String(value));
  const seconds = ltr(`${value}s`);
  switch (kind) {
    case 'hr':
      return { tone, value, text: lower ? t('lower by {value}', { value: shown }) : t('higher by {value}', { value: shown }) };
    case 'spread':
      return { tone, value, text: lower ? t('steadier by {value}', { value: seconds }) : t('less steady by {value}', { value: seconds }) };
    case 'rpe':
      return { tone, value, text: lower ? t('easier by {value}', { value: shown }) : t('harder by {value}', { value: shown }) };
    default:
      return { tone, value, text: lower ? t('{value} faster', { value: seconds }) : t('{value} slower', { value: seconds }) };
  }
}

export type CompareVerdict =
  | { kind: 'self'; judged: CompareRunStats }
  | {
    kind: 'better' | 'worse' | 'same';
    judged: CompareRunStats;
    reference: CompareRunStats;
    answer: string;
    why: string;
    pace: Delta | null;
    hr: Delta | null;
    spread: Delta | null;
    rpe: Delta | null;
  };

/**
 * "Did I improve?": the latest run against the reference. Better = reps faster by more than half a second per km
 * at no more than 2 beats higher; worse = slower by more than half a second.
 */
export function buildVerdict(items: ReadonlyArray<WorkoutComparisonItemDto>, referenceId: string | null): CompareVerdict | null {
  const ordered = orderNewestFirst(items);
  const latest = ordered[0];
  const referenceItem = items.find((item) => item.activityId === referenceId);
  if (!latest || !referenceItem) return null;

  const useMainSet = allHaveMainSet([latest, referenceItem]);
  const judged = buildRunStats(latest, useMainSet);
  if (latest.activityId === referenceItem.activityId) return { kind: 'self', judged };
  const reference = buildRunStats(referenceItem, useMainSet);

  const dp = judged.paceSeconds != null && reference.paceSeconds != null ? judged.paceSeconds - reference.paceSeconds : null;
  const dh = judged.hr != null && reference.hr != null ? judged.hr - reference.hr : null;
  const kind = dp != null && dp < -0.5 && (dh == null || dh <= 2) ? 'better' : dp != null && dp > 0.5 ? 'worse' : 'same';
  const gap = ltr(`${Math.round(Math.abs(dp ?? 0))}s`);
  const answer = kind === 'better'
    ? (useMainSet ? t('Yes. The reps are {value} faster per km', { value: gap }) : t('Yes. {value} faster per km', { value: gap }))
    : kind === 'worse'
      ? (useMainSet ? t('Not this time. The reps are {value} slower per km', { value: gap }) : t('Not this time. {value} slower per km', { value: gap }))
      : t('About the same');

  const details: string[] = [];
  if (dh != null) {
    const beats = ltr(String(Math.round(Math.abs(dh))));
    details.push(Math.round(dh) < 0 ? t('with HR lower by {value}', { value: beats }) : Math.round(dh) > 0 ? t('with HR higher by {value}', { value: beats }) : t('at the same HR'));
  }
  if (judged.rpe != null && reference.rpe != null && judged.rpe !== reference.rpe) {
    const params = { value: ltr(String(judged.rpe)), reference: ltr(String(reference.rpe)) };
    details.push(judged.rpe < reference.rpe ? t('feeling easier ({value} vs {reference})', params) : t('feeling harder ({value} vs {reference})', params));
  }
  const basis = useMainSet
    ? tn(judged.repCount, 'Based on the one rep only.', 'Based on the {count} reps only.')
    : t('Based on the whole run.');
  const versus = details.length > 0
    ? t('{date} vs {reference}: {details}.', {
      date: judged.date,
      reference: reference.date,
      details: details.length === 2 ? t('{first} and {second}', { first: details[0], second: details[1] }) : details[0],
    })
    : t('{date} vs {reference}.', { date: judged.date, reference: reference.date });

  return {
    kind,
    judged,
    reference,
    answer,
    why: `${versus} ${basis}`,
    pace: dp != null ? describeDelta(dp, 'pace') : null,
    hr: dh != null ? describeDelta(dh, 'hr') : null,
    spread: judged.spreadSeconds != null && reference.spreadSeconds != null ? describeDelta(judged.spreadSeconds - reference.spreadSeconds, 'spread') : null,
    rpe: judged.rpe != null && reference.rpe != null ? describeDelta(judged.rpe - reference.rpe, 'rpe') : null,
  };
}

export type TrendPoint = CompareRunStats;

/** The trend, oldest first; shown from three runs. */
export function buildTrend(items: ReadonlyArray<WorkoutComparisonItemDto>): TrendPoint[] {
  const useMainSet = allHaveMainSet(items);
  return orderNewestFirst(items).reverse().map((item) => buildRunStats(item, useMainSet)).filter((point) => point.paceSeconds != null);
}

export function describeTrend(points: ReadonlyArray<TrendPoint>) {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || first === last || first.paceSeconds == null || last.paceSeconds == null) return '';
  const gain = Math.round(first.paceSeconds - last.paceSeconds);
  if (gain <= 0) return t('No gain in pace over this period.');
  const params = { from: first.date, to: last.date, value: ltr(`${gain}s`) };
  const pace = last.isMainSet ? t('From {from} to {to} the reps got {value} faster per km', params) : t('From {from} to {to} the pace got {value} faster per km', params);
  if (first.hr == null || last.hr == null) return `${pace}.`;
  const drop = Math.round(first.hr - last.hr);
  return drop > 0 ? `${pace}${t(', with HR down by {value}.', { value: ltr(String(drop)) })}` : `${pace}${t(', at a similar HR.')}`;
}

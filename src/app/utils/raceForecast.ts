import type {
  RaceForecast,
  RaceForecastConfidence,
  RaceForecastItem,
  RaceForecastSignalKey,
} from '../api/race-forecasts.ts';
import { t } from '../i18n/i18n.ts';
import { formatDurationUnits } from './formatters.ts';
import {
  buildNegativeSplit,
  classifyRaceDistance,
  cumulativeSeconds,
  formatDuration,
  formatPace,
  segmentRanges,
  type RaceDistance,
} from '../components/coach-board/race-plan.ts';

// Coach-side race-time forecast: labels, gaps and the splits of the approved goal (pure, unit-tested).

/** "שינוי" nudges the goal by 15 seconds (like Runna's quick fixes). */
export const GOAL_STEP_SECONDS = 15;
/** The coach sub-screen "דיוק החיזוי" (no nav tab). */
export const RACE_FORECASTS_PATH = '/planning/race-forecasts';
const MIN_GOAL_SECONDS = 60;
const MAX_GOAL_SECONDS = 86_399;

export type DistanceFilter = 'all' | RaceDistance;
export const DISTANCE_FILTERS: DistanceFilter[] = ['all', '5K', '10K', 'HM', 'M'];

export { formatDuration as formatRaceTime };

export function distanceFilterLabel(filter: DistanceFilter): string {
  if (filter === 'all') return t('All');
  if (filter === 'HM') return t('Half marathon');
  if (filter === 'M') return t('Marathon');
  return filter;
}

/** The standard race distances the coach picks from; "אחר" opens a km field. */
export const FORECAST_DISTANCES: ReadonlyArray<number> = [5, 10, 21.1, 42.2];

/** Parses the "אחר" km field: 1..100 km, comma or dot, else null. */
export function parseForecastKm(text: string): number | null {
  const km = Number(text.trim().replace(',', '.'));
  return Number.isFinite(km) && km >= 1 && km <= 100 ? Math.round(km * 100) / 100 : null;
}

/** "10K", "חצי מרתון", or "15 ק"מ" for a non-standard distance. */
export function raceDistanceLabel(km: number): string {
  const distance = classifyRaceDistance(km);
  if (distance) return distanceFilterLabel(distance);
  return t('{km} km', { km: String(Math.round(km * 100) / 100) });
}

export function filterByDistance<T extends { distanceKm: number }>(items: readonly T[], filter: DistanceFilter): T[] {
  return filter === 'all' ? [...items] : items.filter((item) => classifyRaceDistance(item.distanceKm) === filter);
}

export function confidenceLabel(confidence: RaceForecastConfidence | string): string {
  if (confidence === 'high') return t('High confidence');
  if (confidence === 'medium') return t('Medium confidence');
  return t('Low confidence');
}

/** The level word alone, for table cells: "גבוה". */
export function confidenceLevel(confidence: RaceForecastConfidence | string): string {
  if (confidence === 'high') return t('High');
  if (confidence === 'medium') return t('Medium');
  return t('Low');
}

export function confidenceTone(confidence: RaceForecastConfidence | string): 'good' | 'partial' | 'bad' {
  return confidence === 'high' ? 'good' : confidence === 'medium' ? 'partial' : 'bad';
}

export function signalLabel(key: RaceForecastSignalKey | string): string {
  if (key === 'pr') return t('Records and races');
  if (key === 'key') return t('Key sessions');
  return t('All runs');
}

/** "ההצעה איטית ב-1m30s" next to the athlete's goal; '' without one. */
export function suggestionVsGoal(forecastSeconds: number, goalSeconds: number | null | undefined): string {
  if (!goalSeconds) return '';
  const diff = Math.round(forecastSeconds - goalSeconds);
  if (diff === 0) return t('Same as the suggestion');
  const amount = formatDurationUnits(Math.abs(diff));
  return diff > 0 ? t('The suggestion is slower by {amount}', { amount }) : t('The suggestion is faster by {amount}', { amount });
}

/** The result to compare with a forecast or a goal: its time at the race distance when the course was short. */
export function comparableResultSeconds(item: RaceForecastItem): number | null {
  return item.actualAtRaceDistanceSeconds ?? item.actualSeconds ?? null;
}

/** "מסלול קצר · 9.63 ק"מ ב-32:03" when the result was converted to the race distance; '' otherwise. */
export function shortCourseNote(item: RaceForecastItem): string {
  if (!item.actualAtRaceDistanceSeconds || !item.actualSeconds || !item.actualDistanceKm) return '';
  return t('Short course · {km} km in {time}', { km: item.actualDistanceKm.toFixed(2), time: formatDuration(item.actualSeconds) });
}

/** After the race: "אופטימי ב-40s" when the forecast was faster than the result, "שמרני ב-15s" when slower. */
export function resultGapWords(predictedSeconds: number, actualSeconds: number): string {
  const diff = Math.round(predictedSeconds - actualSeconds);
  if (diff === 0) return t('Exact');
  const amount = formatDurationUnits(Math.abs(diff));
  return diff < 0 ? t('Optimistic by {amount}', { amount }) : t('Conservative by {amount}', { amount });
}

/** The result against a reference time: "מהירה ב-28s מההצעה". */
export function resultVs(actualSeconds: number, referenceSeconds: number, reference: 'suggestion' | 'goal'): string {
  const diff = Math.round(actualSeconds - referenceSeconds);
  const amount = formatDurationUnits(Math.abs(diff));
  if (diff === 0) return reference === 'suggestion' ? t('Exactly the suggestion') : t('Exactly the goal');
  if (reference === 'suggestion') {
    return diff < 0 ? t('Faster than the suggestion by {amount}', { amount }) : t('Slower than the suggestion by {amount}', { amount });
  }
  return diff < 0 ? t('Faster than your goal by {amount}', { amount }) : t('Slower than your goal by {amount}', { amount });
}

/** 0.84 → "0.8%"; the absolute value (the sign is told in words). */
export function formatPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${(Math.round(Math.abs(value) * 10) / 10).toFixed(1)}%`;
}

export function readinessPercent(forecast: RaceForecast): number {
  return Math.round(Math.max(0, Math.min(1, forecast.readiness.ratio)) * 100);
}

export function nudgeGoal(seconds: number, delta: number): number {
  return Math.max(MIN_GOAL_SECONDS, Math.min(MAX_GOAL_SECONDS, Math.round(seconds + delta)));
}

export type RaceSplitRow = { range: string; pace: string; cumulative: string };

/** The race-plan negative split of the approved goal (the same one the board builds); [] for other distances. */
export function approvedSplits(distanceKm: number, goalSeconds: number | null | undefined): RaceSplitRow[] {
  const distance = classifyRaceDistance(distanceKm);
  if (!distance || !goalSeconds) return [];
  const segments = buildNegativeSplit(distance, goalSeconds);
  const ranges = segmentRanges(segments);
  const totals = cumulativeSeconds(segments);
  return segments.map((segment, index) => ({
    range: ranges[index],
    pace: formatPace(segment.paceSeconds),
    cumulative: formatDuration(totals[index]),
  }));
}

/** Pace per km of a race time ("4:49"). */
export function racePace(seconds: number, distanceKm: number): string {
  return distanceKm > 0 ? formatPace(seconds / distanceKm) : '—';
}

export type ImpactRow = { key: 'readiness' | 'gaps'; seconds: number };

/**
 * What readiness and missed weeks added to the time. The backend multiplies the VDOT time by
 * (1 + 0.08 × (1 − readiness)) and (1 + 0.005 × missed weeks); the base is recovered from the forecast.
 */
export function forecastImpacts(forecast: RaceForecast): ImpactRow[] {
  const readinessFactor = 1 + 0.08 * (1 - Math.max(0, Math.min(1, forecast.readiness.ratio)));
  const gapsFactor = 1 + 0.005 * forecast.readiness.missedWeeks;
  const base = forecast.forecastSeconds / (readinessFactor * gapsFactor);
  const afterReadiness = base * readinessFactor;
  return [
    { key: 'readiness', seconds: Math.round(afterReadiness - base) },
    { key: 'gaps', seconds: Math.round(forecast.forecastSeconds - afterReadiness) },
  ];
}

/** "+0:40" / "0:00": a signed duration for the breakdown's impact column. */
export function signedDuration(seconds: number): string {
  if (seconds === 0) return '0:00';
  return `${seconds > 0 ? '+' : '−'}${formatDuration(Math.abs(seconds))}`;
}

/** "שישי 30.10" style date of a race day. */
export function raceDayText(date: string): string {
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  const weekday = parsed.toLocaleDateString('he-IL', { weekday: 'long' }).replace(/^יום\s+/, '');
  return `${weekday} ${parsed.getDate()}.${parsed.getMonth() + 1}`;
}

/** "עוד יומיים" / "היום" / "מחר". */
export function daysUntilText(days: number): string {
  if (days <= 0) return t('Today');
  if (days === 1) return t('Tomorrow');
  return t('In {count} days', { count: String(days) });
}

/** The goal the race pacing is built from; the athlete's goal stays a proposal until the coach approves it. */
export function goalSummary(item: Pick<RaceForecastItem, 'approvedGoalSeconds' | 'athleteGoalSeconds' | 'forecast'>) {
  return {
    approved: item.approvedGoalSeconds ?? null,
    athlete: item.athleteGoalSeconds ?? null,
    suggestion: item.forecast?.forecastSeconds ?? null,
  };
}

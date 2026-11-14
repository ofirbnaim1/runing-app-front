import type {
  RaceForecast,
  RaceForecastConfidence,
  RaceForecastItem,
  RaceForecastSignalKey,
} from '../api/race-forecasts.ts';
import { t, tn } from '../i18n/i18n.ts';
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
  if (key === 'pr') return t('Races and records');
  if (key === 'key') return t('Key sessions');
  return t('Steady runs');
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
  // The model time, before the personal calibration moved it (2026-11-08 bug: the calibrated time skewed both rows).
  const model = forecast.uncalibratedSeconds ?? forecast.forecastSeconds;
  const base = model / (readinessFactor * gapsFactor);
  const afterReadiness = base * readinessFactor;
  return [
    { key: 'readiness', seconds: Math.round(afterReadiness - base) },
    { key: 'gaps', seconds: Math.round(model - afterReadiness) },
  ];
}

// Daniels & Gilbert, as the backend RaceForecastCalculator: the race time a VDOT predicts at a distance.
function oxygenCost(metersPerMinute: number) {
  return -4.6 + 0.182258 * metersPerMinute + 0.000104 * metersPerMinute * metersPerMinute;
}
function sustainableFraction(minutes: number) {
  return 0.8 + 0.1894393 * Math.exp(-0.012778 * minutes) + 0.2989558 * Math.exp(-0.1932605 * minutes);
}
function vdotOf(km: number, seconds: number) {
  const minutes = seconds / 60;
  return oxygenCost((km * 1000) / minutes) / sustainableFraction(minutes);
}

/** The time a VDOT predicts at a distance, in whole seconds (the "שווה ערך" column of the evidence). */
export function equivalentSeconds(vdot: number, km: number): number {
  let lo = 60;
  let hi = 40_000;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    if (vdotOf(km, mid) > vdot) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

export type LadderRungKey = RaceForecastSignalKey | 'blend' | 'shift' | 'floor' | 'readiness' | 'gaps' | 'course' | 'calibration' | 'forecast';

/**
 * One rung of the "from the sources to the forecast" ladder. A source carries its own time and weight; a step
 * carries the seconds it adds (signed); a total carries the running time.
 */
export type LadderRung =
  | { key: RaceForecastSignalKey; kind: 'source'; seconds: number; weight: number; count: number; coverage: number }
  | { key: 'shift' | 'floor' | 'readiness' | 'gaps' | 'course' | 'calibration'; kind: 'step'; seconds: number }
  | { key: 'blend' | 'forecast'; kind: 'total'; seconds: number };

/**
 * The ladder rungs, top to bottom: the sources, their weighted blend, every step the model takes and the forecast.
 * The shift and the floor show only when they act. Null on forecasts from before model 3 (no server steps):
 * the breakdown then falls back to the table.
 */
export function forecastLadder(forecast: RaceForecast): LadderRung[] | null {
  const steps = forecast.ladder;
  if (!steps) return null;
  const order: RaceForecastSignalKey[] = ['pr', 'key', 'all'];
  const sources = [...forecast.signals]
    .filter((signal) => signal.count > 0)
    .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
    .map((signal): LadderRung => ({
      key: signal.key, kind: 'source', seconds: signal.timeSeconds, weight: signal.weight, count: signal.count, coverage: signal.coverage,
    }));
  const rungs: LadderRung[] = [...sources, { key: 'blend', kind: 'total', seconds: steps.blendSeconds }];
  if (steps.shiftSeconds !== 0) rungs.push({ key: 'shift', kind: 'step', seconds: steps.shiftSeconds });
  if (steps.floorApplied) rungs.push({ key: 'floor', kind: 'step', seconds: steps.floorSeconds });
  rungs.push(
    { key: 'readiness', kind: 'step', seconds: steps.readinessSeconds },
    { key: 'gaps', kind: 'step', seconds: steps.continuitySeconds },
  );
  // The race course's climb shows only when one was given.
  if (forecast.courseAscentM) rungs.push({ key: 'course', kind: 'step', seconds: steps.courseSeconds ?? 0 });
  rungs.push(
    { key: 'calibration', kind: 'step', seconds: forecast.calibration?.seconds ?? 0 },
    { key: 'forecast', kind: 'total', seconds: forecast.forecastSeconds },
  );
  return rungs;
}

/** The rung a desktop dialog opens on: the heaviest source (the council's default: key sessions). */
export function defaultLadderRung(rungs: readonly LadderRung[]): LadderRungKey {
  const sources = rungs.filter((rung) => rung.kind === 'source');
  if (sources.length === 0) return 'blend';
  return sources.reduce((best, rung) => ((rung as { weight: number }).weight > (best as { weight: number }).weight ? rung : best)).key;
}

/** "2 מירוצים ושיאים · 7 אימוני מפתח · 14 ריצות רגילות": what the forecast rests on, source by source. */
export function forecastBasis(forecast: RaceForecast): string {
  const count = (key: RaceForecastSignalKey) => forecast.signals.find((signal) => signal.key === key)?.count ?? 0;
  const parts: string[] = [];
  if (count('pr') > 0) parts.push(tn(count('pr'), '{count} race or record', '{count} races and records'));
  if (count('key') > 0) {
    parts.push(forecast.mainParts
      ? tn(count('key'), '{count} key session counted', '{count} key sessions counted')
      : tn(count('key'), '{count} fast block', '{count} fast blocks'));
  }
  if (count('all') > 0) parts.push(tn(count('all'), '{count} steady run', '{count} steady runs'));
  return parts.join(' · ');
}

/** "4.11" of an ISO date. */
export function shortDate(date: string | null | undefined): string {
  if (!date) return '—';
  const [, month, day] = date.slice(0, 10).split('-');
  return month && day ? `${Number(day)}.${Number(month)}` : date;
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

// Completed-workout review (approved sketch, 2026-10-19): score grade, score pillars, one-line summary,
// insights, the coach's suggested recommendation and the segments table (planned steps -> km inside each).
// No React and no DOM, so everything here runs under `node --test`.
import type { WorkoutComplianceDto, WorkoutKmSplitDto, WorkoutLapDto, WorkoutStreamPointDto, WorkoutStreamZoneBoundDto } from '../api/contracts.ts';
import type { StepBlock } from './plannedVsActualSummary.ts';
import type { PlanStepSpan } from './planOverlay.ts';
import { movingTimeAtDistance, timeAtDistance } from './streamAnalysis.ts';
import { t, tn } from '../i18n/i18n.ts';
import { lapSeconds } from './lapTime.ts';

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: number, low: number, high: number) {
  return Math.min(high, Math.max(low, value));
}

/** "3:57" (no unit), for sentences. */
export function paceClock(secondsPerKm: number | null | undefined): string {
  if (!finite(secondsPerKm) || secondsPerKm <= 0) return '—';
  const rounded = Math.round(secondsPerKm);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
}

// ---- grade ---------------------------------------------------------------------------------------------

export type ReviewTone = 'good' | 'partial' | 'missed';

export type ReviewGrade = { word: string; tone: ReviewTone };

/** 90+ excellent, 80-89 very good, 70-79 good, 60-69 fair, under 60 needs work. Ring: green from 80, amber 60-79. */
export function reviewGrade(score: number | null | undefined): ReviewGrade | null {
  if (!finite(score)) return null;
  const value = Math.round(score);
  const word = value >= 90 ? t('Excellent') : value >= 80 ? t('Very good') : value >= 70 ? t('Good') : value >= 60 ? t('Fair') : t('Needs work');
  return { word, tone: value >= 80 ? 'good' : value >= 60 ? 'partial' : 'missed' };
}

// ---- pillars -------------------------------------------------------------------------------------------

export type ReviewPillars = {
  /** 0-100 each; null when the part does not apply (no pace targets, fewer than two reps). */
  pace: number | null;
  completion: number | null;
  consistency: number | null;
  /** Half the spread of the rep paces in seconds (shown as ±6″). */
  consistencySeconds: number | null;
  /** Progression runs only (replaces consistency): segments faster than the one before and inside their own target. */
  progression?: { done: number; total: number } | null;
};

/** ±2″ scores 100, ±10″ scores 0 (same rule as the server, rules v4). */
export function consistencyScoreFromSeconds(seconds: number | null | undefined): number | null {
  if (!finite(seconds)) return null;
  return Math.round(clamp(((10 - seconds) / 8) * 100, 0, 100));
}

function pacedWork(blocks: ReadonlyArray<StepBlock>) {
  return blocks.filter((block) => block.kind === 'work' && !block.oneSided && block.targetUnit === 'pace' && finite(block.targetFast) && finite(block.targetSlow));
}

function targetMid(block: StepBlock) {
  return ((block.targetFast as number) + (block.targetSlow as number)) / 2;
}

/** True when every paced work segment has the same target (a plain repeat such as 5×1 km). */
export function sameWorkTargets(blocks: ReadonlyArray<StepBlock>): boolean {
  const work = pacedWork(blocks);
  return work.every((block) => Math.abs(targetMid(block) - targetMid(work[0])) < 1);
}

/**
 * A progression run: the workout type says so (PROG), or two paced work segments at least and every
 * target faster than the one before (3:50, 3:45, 3:40, 3:35).
 */
export function isProgressionRun(blocks: ReadonlyArray<StepBlock>, typeIsProgression = false): boolean {
  const work = pacedWork(blocks);
  if (work.length < 2) return false;
  if (typeIsProgression) return true;
  return work.every((block, index) => index === 0 || targetMid(block) < targetMid(work[index - 1]) - 0.5);
}

/** Segments inside their own target and faster than the segment before (the first one: inside its target). */
export function progressionSteps(blocks: ReadonlyArray<StepBlock>): { done: number; total: number } {
  const work = blocks.filter((block) => block.kind === 'work' && !block.oneSided);
  let done = 0;
  work.forEach((block, index) => {
    const previous = work[index - 1];
    const faster = !previous || (finite(block.actualPaceSeconds) && finite(previous.actualPaceSeconds) && block.actualPaceSeconds < previous.actualPaceSeconds);
    if (block.status === 'in_range' && faster) done += 1;
  });
  return { done, total: work.length };
}

/** Half the spread between the fastest and slowest work rep (two reps at least), in whole seconds. */
export function repSpreadSeconds(blocks: ReadonlyArray<StepBlock>): number | null {
  const paces = blocks.filter((block) => block.kind === 'work' && finite(block.actualPaceSeconds)).map((block) => block.actualPaceSeconds as number);
  if (paces.length < 2) return null;
  return Math.round((Math.max(...paces) - Math.min(...paces)) / 2);
}

/**
 * Server v4 components when present; otherwise the older accuracy fields and a spread computed here.
 * A progression run has no consistency (the spread is the point of it): it gets the progression count instead.
 * The client-side spread is only a fallback for reps that share one target.
 */
export function buildReviewPillars(compliance: WorkoutComplianceDto | null | undefined, blocks: ReadonlyArray<StepBlock>, progression = false): ReviewPillars {
  const c: WorkoutComplianceDto = compliance ?? {};
  const pace = finite(c.paceScore) ? Math.round(c.paceScore) : finite(c.paceAccuracy) ? Math.round(clamp(c.paceAccuracy * 100, 0, 100)) : null;
  const completion = finite(c.completionScore)
    ? Math.round(c.completionScore)
    : finite(c.stepsCompleted) && finite(c.stepsCount) && c.stepsCount > 0 ? Math.round(clamp((c.stepsCompleted / c.stepsCount) * 100, 0, 100)) : null;
  if (progression) return { pace, completion, consistency: null, consistencySeconds: null, progression: progressionSteps(blocks) };
  const consistencySeconds = finite(c.consistencySeconds) ? Math.round(c.consistencySeconds) : sameWorkTargets(blocks) ? repSpreadSeconds(blocks) : null;
  const consistency = finite(c.consistencyScore) ? Math.round(c.consistencyScore) : consistencyScoreFromSeconds(consistencySeconds);
  return { pace, completion, consistency, consistencySeconds, progression: null };
}

/**
 * Planned duration for "of ~1:31:00": timed steps as planned plus distance steps at their target pace
 * (the middle of the range). Null when a distance step has no pace target; `approximate` when any step was estimated.
 */
export function estimatePlannedSeconds(blocks: ReadonlyArray<StepBlock>): { seconds: number; approximate: boolean } | null {
  let seconds = 0;
  let approximate = false;
  for (const block of blocks) {
    if (block.plannedTimeSeconds != null) { seconds += block.plannedTimeSeconds; continue; }
    if (block.plannedDistanceKm == null || block.targetUnit !== 'pace' || !finite(block.targetFast) || !finite(block.targetSlow)) return null;
    seconds += block.plannedDistanceKm * targetMid(block);
    approximate = true;
  }
  return seconds > 0 ? { seconds: Math.round(seconds), approximate } : null;
}

export function pillarTone(value: number | null | undefined): ReviewTone {
  return !finite(value) ? 'partial' : value >= 80 ? 'good' : value >= 60 ? 'partial' : 'missed';
}

// ---- one-line summary ----------------------------------------------------------------------------------

const DEVIATION_CLOSE_SECONDS = 10;
// The last recovery ended this many beats above the first: the rests were too short.
const POOR_RECOVERY_BPM = 15;

function workBlocks(blocks: ReadonlyArray<StepBlock>) {
  return blocks.filter((block) => block.kind === 'work');
}

/** The sentence under the ring, always with numbers. */
export function buildReviewSentence(blocks: ReadonlyArray<StepBlock>, pillars: ReviewPillars, volume?: { plannedKm: number | null; actualKm: number | null }): string {
  const work = workBlocks(blocks);
  const notRun = work.filter((block) => block.status === 'not_run').length;
  // Completion is scored on the work segments only, so "in full" also needs the distance (a short cool-down is not full).
  const distanceShort = volume?.plannedKm != null && volume.actualKm != null && volume.actualKm < volume.plannedKm * 0.95;
  const volumeDone = pillars.completion != null && pillars.completion >= 100 && !distanceShort;
  if (pillars.progression && work.length >= 2) {
    const inRange = work.filter((block) => block.status === 'in_range').length;
    if (notRun > 0) return t('{done} of {total} segments were run.', { done: work.length - notRun, total: work.length });
    return pillars.progression.done === work.length
      ? t('{inRange} of {total} segments in range, each faster than the one before.', { inRange, total: work.length })
      : t('{inRange} of {total} segments in the target range.', { inRange, total: work.length });
  }
  const tail = volumeDone ? ` ${t('The volume was completed in full.')}` : '';
  if (work.length >= 2) {
    if (notRun > 0) return t('{done} of {total} reps were run.', { done: work.length - notRun, total: work.length });
    const inRange = work.filter((block) => block.status === 'in_range').length;
    const close = work.filter((block) => block.status === 'slight').length;
    const base = t('{inRange} of {total} reps in the target range', { inRange, total: work.length });
    const closePart = close > 0 && inRange < work.length ? tn(close, ', and one close to it.', ', and {count} close to it.') : '.';
    return `${base}${closePart}${tail}`;
  }
  const main = work[0];
  if (main && main.targetUnit === 'pace' && finite(main.actualPaceSeconds)) {
    const pace = paceClock(main.actualPaceSeconds);
    if (main.status === 'not_run') return t('The main segment was not run.');
    const dev = finite(main.deviation) ? Math.round(main.deviation) : 0;
    const where = dev === 0
      ? t('The main segment at {pace}, inside the target range.', { pace })
      : dev < 0
        ? t('The main segment at {pace}, {seconds}s faster than the target range.', { pace, seconds: Math.abs(dev) })
        : t('The main segment at {pace}, {seconds}s slower than the target range.', { pace, seconds: dev });
    return `${where}${tail}`;
  }
  const easy = blocks.filter((block) => block.oneSided && block.status !== 'not_run');
  if (easy.length > 0 && work.every((block) => block.oneSided)) {
    const tooFast = easy.filter((block) => block.status === 'big' || block.status === 'slight');
    return tooFast.length === 0 ? `${t('The whole run inside the easy range.')}${tail}` : `${t('Parts of the run were faster than the easy range.')}${tail}`;
  }
  return volumeDone ? t('The volume was completed in full.') : '';
}

/**
 * Badge beside the grade: "Main segment 3:42 avg" (distance-weighted pace of the work segments), or the actual
 * path of a progression, "Main segment 3:49 → 3:34". Null without paced work segments.
 */
export function mainSegmentBadge(blocks: ReadonlyArray<StepBlock>, progression: boolean): string | null {
  const work = blocks.filter((block) => block.kind === 'work' && !block.oneSided && finite(block.actualPaceSeconds));
  if (work.length === 0 || pacedWork(blocks).length === 0) return null;
  if (progression && work.length >= 2) {
    return t('Main segment {from} → {to}', { from: paceClock(work[0].actualPaceSeconds), to: paceClock(work[work.length - 1].actualPaceSeconds) });
  }
  let km = 0;
  let seconds = 0;
  for (const block of work) {
    if (block.actualDistanceKm != null && block.actualTimeSeconds != null) { km += block.actualDistanceKm; seconds += block.actualTimeSeconds; }
  }
  const pace = km > 0 ? seconds / km : work[0].actualPaceSeconds;
  return t('Main segment {pace} avg', { pace: paceClock(pace) });
}

// ---- stream helpers ------------------------------------------------------------------------------------

type Window = { startMeters: number; endMeters: number };

/** Mean of a stream field for the samples inside a distance window (null without samples). */
export function meanInWindow(points: ReadonlyArray<WorkoutStreamPointDto>, window: Window, field: 'hr' | 'cad'): number | null {
  let sum = 0;
  let count = 0;
  for (const point of points) {
    const value = point[field];
    if (!finite(point.d) || !finite(value) || value <= 0) continue;
    if (point.d >= window.startMeters && point.d < window.endMeters) { sum += value; count += 1; }
  }
  return count > 0 ? sum / count : null;
}

function maxInWindow(points: ReadonlyArray<WorkoutStreamPointDto>, window: Window): number | null {
  let max: number | null = null;
  for (const point of points) {
    if (!finite(point.d) || !finite(point.hr) || point.hr <= 0) continue;
    if (point.d >= window.startMeters && point.d < window.endMeters) max = max == null ? point.hr : Math.max(max, point.hr);
  }
  return max;
}

/** Mean HR of the last `seconds` of a window (the heart rate a recovery ended on). */
export function endHr(points: ReadonlyArray<WorkoutStreamPointDto>, window: Window, seconds = 15): number | null {
  const end = timeAtDistance(points, window.endMeters);
  if (end == null) return null;
  let sum = 0;
  let count = 0;
  for (const point of points) {
    if (!finite(point.d) || !finite(point.hr) || point.hr <= 0) continue;
    if (point.d >= window.startMeters && point.d <= window.endMeters && point.t >= end - seconds && point.t <= end) { sum += point.hr; count += 1; }
  }
  return count > 0 ? Math.round(sum / count) : null;
}

/** HR zone (1-5) of a heart rate by the stream's zone bounds, null without bounds. */
export function zoneOfHr(hr: number | null | undefined, zones: ReadonlyArray<WorkoutStreamZoneBoundDto> | null | undefined): number | null {
  if (!finite(hr) || !zones?.length) return null;
  const sorted = [...zones].sort((a, b) => a.zone - b.zone);
  let zone: number | null = null;
  for (const bound of sorted) {
    if (finite(bound.lowBpm) && hr >= bound.lowBpm) zone = bound.zone;
  }
  return zone ?? sorted[0].zone;
}

// ---- insights ------------------------------------------------------------------------------------------

export type InsightId =
  | 'fast_start' | 'fade' | 'easy_too_fast' | 'poor_recovery' | 'hr_drift' | 'cadence_drop'
  | 'high_consistency' | 'negative_split' | 'full_completion' | 'good_recovery' | 'reps_in_range';

export type ReviewInsight = { id: InsightId; side: 'good' | 'improve'; title: string; text: string };

export type ReviewInsights = { good: ReviewInsight[]; improve: ReviewInsight[] };

export type InsightContext = {
  blocks: ReadonlyArray<StepBlock>;
  spans?: ReadonlyArray<PlanStepSpan>;
  points?: ReadonlyArray<WorkoutStreamPointDto>;
  zones?: ReadonlyArray<WorkoutStreamZoneBoundDto> | null;
  pillars: ReviewPillars;
  /** Planned vs actual total distance (km), for "full completion". */
  plannedKm?: number | null;
  actualKm?: number | null;
};

const MAX_PER_SIDE = 2;

function spanOf(spans: ReadonlyArray<PlanStepSpan> | undefined, stepIndex: number) {
  return spans?.find((span) => span.stepIndex === stepIndex) ?? null;
}

/** Rules from the spec (section 04), at most two per side, most severe first. Never invents a finding. */
export function buildInsights(context: InsightContext): ReviewInsights {
  const { blocks, spans, points = [], zones, pillars } = context;
  const work = workBlocks(blocks).filter((block) => block.status !== 'not_run');
  const judged = work.filter((block) => block.targetUnit === 'pace' && finite(block.deviation) && !block.oneSided);
  const improve: ReviewInsight[] = [];
  const good: ReviewInsight[] = [];

  // Improve: fast start.
  const first = judged[0];
  if (judged.length >= 2 && first.repNumber === 1 && (first.deviation as number) <= -3) {
    improve.push({ id: 'fast_start', side: 'improve', title: t('Fast start:'), text: t('rep 1 was {seconds}s faster than the range.', { seconds: Math.abs(Math.round(first.deviation as number)) }) });
  }
  // Improve: fade in one of the last two reps.
  if (judged.length >= 3) {
    const lastTwo = judged.slice(-2).filter((block) => (block.deviation as number) >= 3);
    const worst = lastTwo.sort((a, b) => (b.deviation as number) - (a.deviation as number))[0];
    if (worst) {
      const span = spanOf(spans, worst.stepIndex);
      const max = span && points.length ? maxInWindow(points, span) : null;
      const zone = zoneOfHr(max, zones);
      const base = t('rep {number} was {seconds}s slow', { number: worst.repNumber ?? '', seconds: Math.round(worst.deviation as number) });
      const hrPart = max != null && zone != null && zone >= 5 ? t(', and the heart rate reached zone 5 ({bpm}).', { bpm: Math.round(max) }) : '.';
      improve.push({ id: 'fade', side: 'improve', title: t('Fading at the end:'), text: `${base}${hrPart}` });
    }
  }
  // Improve: easy too fast (more than 10″ faster than the easy range).
  const easyFast = blocks.filter((block) => block.oneSided && finite(block.deviation) && (block.deviation as number) < -DEVIATION_CLOSE_SECONDS)
    .sort((a, b) => (a.deviation as number) - (b.deviation as number))[0];
  if (easyFast) {
    improve.push({ id: 'easy_too_fast', side: 'improve', title: t('Easy run too fast:'), text: t('{seconds}s faster than the easy range.', { seconds: Math.abs(Math.round(easyFast.deviation as number)) }) });
  }
  // Recovery HR (stream needed): the HR each recovery ended on. Only recoveries followed by a rep count: a last
  // recovery cut short when the run ended says nothing about readiness for the next rep.
  const lastRunWork = blocks.reduce((last, block, index) => (block.kind === 'work' && block.status !== 'not_run' ? index : last), -1);
  const recoveries = blocks.filter((block, index) => block.kind === 'recovery' && block.status !== 'not_run' && index < lastRunWork);
  const recoveryEnds = points.length && spans?.length
    ? recoveries.map((block) => spanOf(spans, block.stepIndex)).filter((span): span is PlanStepSpan => span != null).map((span) => endHr(points, span)).filter(finite)
    : [];
  if (recoveryEnds.length >= 2) {
    const firstEnd = recoveryEnds[0];
    const lastEnd = recoveryEnds[recoveryEnds.length - 1];
    if (lastEnd - firstEnd >= POOR_RECOVERY_BPM) {
      improve.push({ id: 'poor_recovery', side: 'improve', title: t('Short recovery:'), text: t('the heart rate ended the last recovery at {bpm}, {delta} beats above the first.', { bpm: lastEnd, delta: lastEnd - firstEnd }) });
    } else {
      const ceiling = Math.ceil(Math.max(...recoveryEnds) / 5) * 5;
      const z3 = zones?.find((bound) => bound.zone === 3)?.lowBpm;
      if (!finite(z3) || ceiling <= z3 + 5) {
        good.push({ id: 'good_recovery', side: 'good', title: t('Good recovery:'), text: t('the heart rate dropped below {bpm} before every rep.', { bpm: ceiling }) });
      }
    }
  }
  // Improve: HR drift over the longest steady work segment (15 min at least, pace within 2%).
  const longest = [...work].filter((block) => (block.actualTimeSeconds ?? 0) >= 900).sort((a, b) => (b.actualTimeSeconds ?? 0) - (a.actualTimeSeconds ?? 0))[0];
  const longestSpan = longest ? spanOf(spans, longest.stepIndex) : null;
  if (longestSpan && points.length) {
    const mid = (longestSpan.startMeters + longestSpan.endMeters) / 2;
    const hr1 = meanInWindow(points, { startMeters: longestSpan.startMeters, endMeters: mid }, 'hr');
    const hr2 = meanInWindow(points, { startMeters: mid, endMeters: longestSpan.endMeters }, 'hr');
    const t0 = movingTimeAtDistance(points, longestSpan.startMeters);
    const tm = movingTimeAtDistance(points, mid);
    const t1 = movingTimeAtDistance(points, longestSpan.endMeters);
    if (hr1 && hr2 && t0 != null && tm != null && t1 != null && tm > t0 && t1 > tm) {
      const paceChange = Math.abs((t1 - tm) - (tm - t0)) / (tm - t0);
      const drift = (hr2 - hr1) / hr1;
      if (paceChange <= 0.02 && drift > 0.05) {
        improve.push({ id: 'hr_drift', side: 'improve', title: t('Heart-rate drift:'), text: t('at a steady pace the heart rate rose {percent}% from the first half to the second.', { percent: Math.round(drift * 100) }) });
      }
    }
  }
  // Improve: cadence drop (4 reps at least: the last two vs the first two).
  if (work.length >= 4 && points.length && spans?.length) {
    const cad = work.map((block) => { const span = spanOf(spans, block.stepIndex); return span ? meanInWindow(points, span, 'cad') : null; });
    if (cad.every(finite)) {
      const values = cad as number[];
      const head = (values[0] + values[1]) / 2;
      const end = (values[values.length - 1] + values[values.length - 2]) / 2;
      if (head - end >= 4) {
        improve.push({ id: 'cadence_drop', side: 'improve', title: t('Cadence drop:'), text: t('{drop} steps per minute fewer in the last two reps than in the first.', { drop: Math.round(head - end) }) });
      }
    }
  }

  // Good: reps in range, as a count ("31/48 segments"), not a list of numbers.
  const inRangeReps = judged.filter((block) => block.status === 'in_range').length;
  const spread = pillars.consistencySeconds;
  // Segments of a progression or a tempo run are "segments", not "reps".
  const segmentWords = judged.some((block) => block.workLabel === 'segment');
  if (inRangeReps >= 2) {
    const all = inRangeReps === judged.length;
    const count = { count: inRangeReps, total: judged.length };
    const title = all ? (segmentWords ? t('All segments in range:') : t('All reps in range:')) : segmentWords ? t('{count}/{total} segments', count) : t('{count}/{total} reps', count);
    const text = all ? (segmentWords ? t('every segment inside its target range.') : t('every rep inside the target range.')) : t('were inside the target range.');
    good.push({ id: 'reps_in_range', side: 'good', title, text });
  }
  // Good: negative split (every rep faster than the one before, all in range; three reps at least).
  const paces = judged.map((block) => block.actualPaceSeconds);
  if (judged.length >= 3 && judged.every((block) => block.status === 'in_range') && paces.every((pace, i) => i === 0 || (finite(pace) && finite(paces[i - 1]) && pace < (paces[i - 1] as number)))) {
    good.unshift({ id: 'negative_split', side: 'good', title: t('Negative split:'), text: segmentWords ? t('every segment faster than the one before, all inside their range.') : t('every rep faster than the one before, all inside the range.') });
  }
  // Good: high consistency.
  if (finite(spread) && spread <= 2 && work.length >= 2) {
    good.push({ id: 'high_consistency', side: 'good', title: t('High consistency:'), text: t('a spread of only ±{seconds}s between the reps.', { seconds: spread }) });
  }
  // Good: full completion (every work step run and the distance within 3%).
  const { plannedKm, actualKm } = context;
  if (pillars.completion != null && pillars.completion >= 100 && finite(plannedKm) && finite(actualKm) && plannedKm > 0 && Math.abs(actualKm - plannedKm) / plannedKm <= 0.03) {
    good.push({ id: 'full_completion', side: 'good', title: t('Full completion:'), text: t('every work segment was run and the distance matches the plan.') });
  }

  return { good: good.slice(0, MAX_PER_SIDE), improve: improve.slice(0, MAX_PER_SIDE) };
}

// ---- coach recommendation ------------------------------------------------------------------------------

/** The suggested note for the next workout, built from the improve findings (the coach edits or dismisses it). */
export function buildRecommendation(insights: ReviewInsights, blocks: ReadonlyArray<StepBlock>): string {
  const firstRep = workBlocks(blocks).find((block) => block.targetUnit === 'pace' && finite(block.targetFast) && finite(block.targetSlow));
  const mid = firstRep ? paceClock(Math.ceil(((firstRep.targetFast as number) + (firstRep.targetSlow as number)) / 2)) : null;
  const parts: string[] = [];
  for (const insight of insights.improve) {
    switch (insight.id) {
      case 'fast_start': parts.push(mid ? t('Open rep 1 at {pace} and save strength for the last one.', { pace: mid }) : t('Open the first rep calmer and save strength for the last one.')); break;
      case 'fade': parts.push(t('If the last rep gets hard, shorten it rather than slow down.')); break;
      case 'easy_too_fast': parts.push(t('Keep the easy parts truly easy, even if it feels slow.')); break;
      case 'poor_recovery': parts.push(t('Make the recoveries longer or slower, so every rep starts fresh.')); break;
      case 'hr_drift': parts.push(t('Start calmer and drink on the way: the heart-rate drift points to fatigue or heat.')); break;
      case 'cadence_drop': parts.push(t('Toward the end, think short and quick steps to hold the cadence.')); break;
      default: break;
    }
  }
  return parts.length > 0 ? parts.join(' ') : t('A clean session. Keep the same progression next week.');
}

// ---- segments table ------------------------------------------------------------------------------------

export type SegmentKm = {
  key: string;
  /** 1-based km inside the segment. */
  index: number;
  distanceMeters: number;
  timeSeconds: number;
  paceSeconds: number;
  avgHr: number | null;
};

const MIN_SUB_KM_METERS = 100;

// A watch auto-lap is 1 km; Garmin stores its distance rounded to 10 m.
const KM_LAP_TOLERANCE_KM = 0.02;

function lapPaceSeconds(lap: WorkoutLapDto): number | null {
  if (lap.distanceKm > 0 && lap.exactTimeSeconds != null && lap.exactTimeSeconds > 0) return lap.exactTimeSeconds / lap.distanceKm;
  const match = /^(\d+):(\d{2})/.exec(lap.avgPace ?? '');
  if (match) return Number(match[1]) * 60 + Number(match[2]);
  return lap.distanceKm > 0 && lap.timeSeconds > 0 ? lap.timeSeconds / lap.distanceKm : null;
}

/**
 * The km inside one segment as the watch recorded them, when its laps are km auto-laps (each 1 km but the last):
 * Garmin's own time, pace and HR, so a km reads exactly what the watch shows. Null when the laps don't split by km.
 */
export function lapSegmentKms(laps: ReadonlyArray<WorkoutLapDto> | null | undefined): SegmentKm[] | null {
  if (!laps || laps.length < 2) return null;
  const kept = laps.filter((lap, index) => index < laps.length - 1 || lap.distanceKm * 1000 >= MIN_SUB_KM_METERS);
  if (kept.length < 2) return null;
  const fullKms = kept.slice(0, -1).every((lap) => Math.abs(lap.distanceKm - 1) <= KM_LAP_TOLERANCE_KM);
  const last = kept[kept.length - 1];
  if (!fullKms || last.distanceKm > 1 + KM_LAP_TOLERANCE_KM) return null;
  const rows: SegmentKm[] = [];
  for (const [position, lap] of kept.entries()) {
    const pace = lapPaceSeconds(lap);
    if (pace == null || !(lap.timeSeconds > 0)) return null;
    const index = position + 1;
    rows.push({ key: `km-${index}`, index, distanceMeters: Math.round(lap.distanceKm * 1000), timeSeconds: lapSeconds(lap), paceSeconds: pace, avgHr: lap.avgHr > 0 ? Math.round(lap.avgHr) : null });
  }
  return rows;
}

/** The km inside one segment, read from the stream: full kms from the segment start, then the remainder. */
export function splitSegmentKms(points: ReadonlyArray<WorkoutStreamPointDto>, window: Window): SegmentKm[] {
  const length = window.endMeters - window.startMeters;
  if (!(length > 0) || points.length < 2) return [];
  const rows: SegmentKm[] = [];
  for (let from = window.startMeters, index = 1; from < window.endMeters - 1; from += 1000, index += 1) {
    const to = Math.min(window.endMeters, from + 1000);
    const distance = to - from;
    if (distance < MIN_SUB_KM_METERS && rows.length > 0) break;
    const t0 = movingTimeAtDistance(points, from);
    const t1 = movingTimeAtDistance(points, to);
    if (t0 == null || t1 == null || !(t1 > t0)) return [];
    const hr = meanInWindow(points, { startMeters: from, endMeters: to }, 'hr');
    rows.push({ key: `km-${index}`, index, distanceMeters: Math.round(distance), timeSeconds: t1 - t0, paceSeconds: (t1 - t0) / (distance / 1000), avgHr: hr != null ? Math.round(hr) : null });
  }
  return rows;
}

export type FastestKm = {
  /** 1-based km of the run. */
  km: number;
  timeSeconds: number;
  paceSeconds: number;
  avgHr: number | null;
  elevationGainMeters: number | null;
  /** The planned step the km mostly fell in, null when no span covers it. */
  stepIndex: number | null;
  /** Where the km starts and ends, in metres from the start of the run. */
  startMeters: number;
  endMeters: number;
};

/** The fastest full km of the run (same rule as the km splits: 995 m at least) and the step it fell in. */
export function findFastestKm(splits: ReadonlyArray<WorkoutKmSplitDto>, spans?: ReadonlyArray<PlanStepSpan>): FastestKm | null {
  let best: { split: WorkoutKmSplitDto; start: number } | null = null;
  let start = 0;
  for (const split of splits) {
    if (split.distanceMeters >= 995 && finite(split.paceSecondsPerKm) && split.paceSecondsPerKm > 0 && (!best || split.paceSecondsPerKm < (best.split.paceSecondsPerKm as number))) best = { split, start };
    start += finite(split.distanceMeters) ? split.distanceMeters : 0;
  }
  if (!best) return null;
  const from = best.start;
  const to = best.start + best.split.distanceMeters;
  let stepIndex: number | null = null;
  let overlap = 0;
  for (const span of spans ?? []) {
    const shared = Math.min(to, span.endMeters) - Math.max(from, span.startMeters);
    if (shared > overlap) { overlap = shared; stepIndex = span.stepIndex; }
  }
  return {
    km: best.split.km,
    timeSeconds: best.split.timeSeconds,
    paceSeconds: best.split.paceSecondsPerKm as number,
    avgHr: finite(best.split.avgHr) && best.split.avgHr > 0 ? Math.round(best.split.avgHr) : null,
    elevationGainMeters: finite(best.split.elevationGainMeters) ? Math.round(best.split.elevationGainMeters) : null,
    stepIndex,
    startMeters: from,
    endMeters: to,
  };
}

/** Seconds spent in zone 4 and above, and its share of the run (0-100). */
export function hardZoneTime(zoneSeconds: ReadonlyArray<number | null | undefined> | null | undefined): { seconds: number; percent: number } | null {
  if (!zoneSeconds || zoneSeconds.length < 5) return null;
  const values = zoneSeconds.map((value) => (finite(value) && value > 0 ? value : 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return null;
  const hard = values[3] + values[4];
  return { seconds: hard, percent: Math.round((hard / total) * 100) };
}

/** The step to select on the profile bar by default: the work step that missed its target by the most. */
export function defaultSelectedStep(blocks: ReadonlyArray<StepBlock>): number | null {
  let pick: StepBlock | null = null;
  for (const block of blocks) {
    if (block.status === 'not_run' || !finite(block.deviation)) continue;
    if (!pick || Math.abs(block.deviation) > Math.abs(pick.deviation as number)) pick = block;
  }
  return (pick ?? blocks.find((block) => block.kind === 'work') ?? blocks[0])?.stepIndex ?? null;
}

const DISMISS_PREFIX = 'runningapp.review.dismissed.';

/** The coach dismissed the suggestion for this run (per browser; never throws). */
export function readRecommendationDismissed(activityId: string): boolean {
  try { return globalThis.localStorage?.getItem(DISMISS_PREFIX + activityId) === '1'; } catch { return false; }
}

export function writeRecommendationDismissed(activityId: string): void {
  try { globalThis.localStorage?.setItem(DISMISS_PREFIX + activityId, '1'); } catch { /* storage blocked: the card simply comes back */ }
}

export type SegmentStreamStats = { avgHr: number | null; maxHr: number | null; cadence: number | null; zone: number | null };

/** Heart rate (mean and max), cadence and HR zone of one planned step, read from the stream. */
export function segmentStreamStats(
  points: ReadonlyArray<WorkoutStreamPointDto>,
  span: Window | null | undefined,
  zones?: ReadonlyArray<WorkoutStreamZoneBoundDto> | null,
): SegmentStreamStats {
  if (!span || points.length === 0) return { avgHr: null, maxHr: null, cadence: null, zone: null };
  const hr = meanInWindow(points, span, 'hr');
  const cad = meanInWindow(points, span, 'cad');
  return { avgHr: hr != null ? Math.round(hr) : null, maxHr: maxInWindow(points, span), cadence: cad != null ? Math.round(cad) : null, zone: zoneOfHr(hr, zones) };
}

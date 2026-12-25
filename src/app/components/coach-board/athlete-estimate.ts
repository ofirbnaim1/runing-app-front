import type { AthletePaceAnchors, WorkoutStep } from '../../api/planning-contracts.ts';
import { tk } from '../../i18n/i18n.ts';
import { applyVdotAdjustment, parseVdotTarget, type VdotTarget } from '../planning/vdot-targets.ts';
import { easyHrBand } from './weekly-targets.ts';

/** The server's WeekAutofillSettings.DefaultEasyHrLow/High: "hr easy" for an athlete with no max HR. */
export const EASY_HR_DEFAULT_LOW = 150;
export const EASY_HR_DEFAULT_HIGH = 155;

// The coach board's per-athlete preview of a library workout: the same estimate the server stores when the
// workout is assigned (PlannedEstimateService + PlannedStepEstimateResolver + WorkoutTargetResolutionService),
// computed in the browser from the athlete's Daniels paces so the Library can show it before assigning.

export type AthletePaceContext = {
  anchors: AthletePaceAnchors | null | undefined;
  /** The profile threshold pace; `pace ±Ns` and `N% easier` are relative to it. */
  thresholdPaceSeconds?: number | null;
  /** The profile max HR: a heart-rate target in the builder starts from this athlete's easy band. */
  maxHr?: number | null;
};

export type StepEstimate = {
  seconds: number | null;
  meters: number | null;
  pace: number | null;
  /** Time, distance and pace are all known (server status "Computed"). */
  computed: boolean;
};

export type WorkoutPart = 'warmup' | 'main' | 'cooldown';

export type PartEstimate = {
  seconds: number;
  meters: number;
  /** Average pace of the running in the part (recoveries left out); null when part of it is unknown. */
  avgPace: number | null;
  /** Meters of the running only, recoveries left out (a time-only step without a pace at 5:00/km). */
  workMeters: number;
  /** Seconds of the running only, recoveries left out (a distance-only step without a pace at 5:00/km). */
  workSeconds: number;
};

export type WorkoutEstimate = {
  status: 'complete' | 'partial' | 'unavailable';
  seconds: number | null;
  meters: number | null;
  /** Only for a complete estimate, as on the server. */
  avgPace: number | null;
  parts: Record<WorkoutPart, PartEstimate | null>;
};

/** Walking recovery is independent of the athlete's running pace (server: ResolveEffortPaceSeconds). */
export const WALK_PACE_SECONDS = 600;
const EASY_WITHOUT_EASY_COLUMN_FACTOR = 1.25;

export function anchorPace(anchors: AthletePaceAnchors, target: VdotTarget): number | null {
  switch (target) {
    case 'vdot_easy': return anchors.easy;
    case 'vdot_marathon': return anchors.marathon;
    case 'vdot_half': return anchors.half;
    case 'vdot_threshold': return anchors.threshold;
    case 'vdot_10k': return anchors.tenK;
    case 'vdot_5k': return anchors.fiveK;
    case 'vdot_interval': return anchors.interval;
    case 'vdot_repetition': return anchors.repetition;
    default: return null;
  }
}

const HEART_RATE_TARGET = /\bhr\b|bpm/i;
const EASY_HEART_RATE = /^\s*hr\s*easy\s*$/i;

/**
 * The bpm a heart-rate step means for this athlete, as the server resolves it: "hr easy" = their own easy band
 * (the club default band without a max HR), "hr 150-155 bpm" as typed, "hr 85%" of their max HR. Null otherwise.
 */
export function heartRateBandFor(plannedNotes: string | null | undefined, context: AthletePaceContext): { low: number; high: number } | null {
  const value = (plannedNotes ?? '').trim();
  if (/^hr\s*easy$/i.test(value)) return easyHrBand(context.maxHr) ?? { low: EASY_HR_DEFAULT_LOW, high: EASY_HR_DEFAULT_HIGH };
  const band = /^hr\s*(\d{2,3})(?:\s*[-–]\s*(\d{2,3}))?\s*bpm$/i.exec(value);
  if (band) return { low: Number(band[1]), high: Number(band[2] ?? band[1]) };
  const percent = /^hr\s*(\d+(?:\.\d+)?)\s*%$/i.exec(value);
  const max = positive(context.maxHr);
  if (percent && max) {
    const bpm = Math.round((max * Number(percent[1])) / 100);
    return { low: bpm, high: bpm };
  }
  return null;
}

const positive = (value: number | null | undefined): number | null => (value != null && Number.isFinite(value) && value > 0 ? value : null);

/** The pace (s/km) a step target resolves to for this athlete; null for heart-rate, notes or unknown paces. */
export function resolveTargetPace(plannedNotes: string | null | undefined, context: AthletePaceContext): number | null {
  const value = (plannedNotes ?? '').trim();
  if (!value) return null;
  const anchors = context.anchors ?? null;

  const fixed = value.match(/^(\d{1,2}):([0-5]\d)(?::\d{2})?(?:\s*\/km)?$/i);
  if (fixed) return positive(Number(fixed[1]) * 60 + Number(fixed[2]));

  const vdot = parseVdotTarget(value);
  if (vdot) {
    return anchors ? applyVdotAdjustment(anchorPace(anchors, vdot.target), vdot) : null;
  }

  const threshold = positive(context.thresholdPaceSeconds);
  const relative = value.match(/^pace\s*([+-])\s*(\d+)\s*s$/i);
  if (relative) return threshold == null ? null : positive(threshold + Number(relative[2]) * (relative[1] === '-' ? -1 : 1));

  const intensity = value.match(/^pace\s*intensity\s*(\d+(?:\.\d+)?)\s*%$/i);
  if (intensity) {
    const percent = Number(intensity[1]);
    return threshold == null || percent <= 0 ? null : positive(Math.round(threshold / (percent / 100)));
  }

  const percentage = value.match(/^(\d+(?:\.\d+)?)\s*%\s*(easier|slower|harder|faster)$/i);
  if (percentage) {
    if (threshold == null) return null;
    const percent = Number(percentage[1]);
    const slower = ['easier', 'slower'].includes(percentage[2].toLowerCase());
    return positive(Math.round(threshold * (slower ? 1 + percent / 100 : 1 - percent / 100)));
  }

  const effort = value.toLowerCase();
  if (effort === 'walk') return WALK_PACE_SECONDS;
  if (!anchors) return null;
  switch (effort) {
    case 'easy': return anchors.easy ?? Math.round(anchors.threshold * EASY_WITHOUT_EASY_COLUMN_FACTOR);
    case 'med':
    case 'medium': return anchors.marathon;
    case 'fast': return anchors.threshold;
    case 'hard': return anchors.interval;
    default: return null;
  }
}

export type FeelWord = 'easy' | 'medium' | 'fast' | 'walk' | 'feel';

export const FEEL_LABELS: Readonly<Record<FeelWord, string>> = {
  easy: tk('Easy'),
  medium: tk('Medium'),
  fast: tk('Fast'),
  walk: tk('Walk'),
  feel: tk('by feel'),
};

/** How the builder stores "לפי תחושה" (ANCHOR_NOTES.feel). */
const FEEL_NOTES = 'לפי תחושה';

/**
 * The effort word of a target run by feel (קל / בינוני / מהיר / הליכה / לפי תחושה); null for a pace, a Daniels
 * anchor or heart rate. The pace behind the word only estimates time and distance and is never shown as a target.
 */
export function feelWordOf(plannedNotes: string | null | undefined): FeelWord | null {
  const value = (plannedNotes ?? '').trim();
  if (value === FEEL_NOTES) return 'feel';
  const effort = value.toLowerCase();
  if (effort === 'med') return 'medium';
  return effort === 'easy' || effort === 'medium' || effort === 'fast' || effort === 'walk' ? effort : null;
}

function isRepeat(step: WorkoutStep): boolean {
  return (step.stepType || '').toLowerCase() === 'repeat';
}

function isRecovery(step: WorkoutStep): boolean {
  return ['recover', 'recovery', 'rest'].includes((step.stepType || '').toLowerCase());
}

/**
 * Part of the workout is run by feel (an easy jog recovery and a walk aside): its pace only guesses the
 * length, so the totals are marked ≈.
 */
export function runsByFeel(steps: ReadonlyArray<WorkoutStep> | null | undefined): boolean {
  return (steps ?? []).some((step) => {
    if (isRepeat(step)) return runsByFeel(step.children);
    const feel = feelWordOf(step.plannedNotes);
    return feel !== null && feel !== 'walk' && !(feel === 'easy' && isRecovery(step));
  });
}

function isOpenStep(step: WorkoutStep): boolean {
  return step.advancementType === 'lap_button_press' || step.durationKind === 'heart_rate';
}

function repeatCount(step: WorkoutStep): number {
  return Math.max(1, Math.round(Number(step.repeatCount) || 1));
}

function toSeconds(value: number, unit: string): number {
  if (['minutes', 'minute', 'min'].includes(unit)) return value * 60;
  if (['hours', 'hour'].includes(unit)) return value * 3600;
  return value;
}

function toMeters(value: number, unit: string): number {
  return unit === 'km' ? value * 1000 : value;
}

export function estimateLeaf(step: WorkoutStep, context: AthletePaceContext): StepEstimate {
  const value = Number(step.durationValue) || 0;
  const open = isOpenStep(step);
  let seconds = !open && value > 0 && step.durationKind === 'time' ? Math.round(toSeconds(value, step.durationUnit)) : null;
  let meters = !open && value > 0 && step.durationKind === 'distance' ? Math.round(toMeters(value, step.durationUnit)) : null;
  let pace = resolveTargetPace(step.plannedNotes, context);
  // A timed step with no target at all (a "20m" warm-up, a jog recovery) is run easy, as on the server
  // (PlannedEstimateService): the total counts the jog ("of 25.6", not "of 23.4"). The same for a step measured by
  // distance (a "400 m" jog): its time is estimated at the easy pace, so the workout's time is not the repetitions
  // alone (owner 2026-12-15: a 20 km session read "about 54 minutes").
  if (pace == null && (seconds != null) !== (meters != null) && !HEART_RATE_TARGET.test(step.plannedNotes ?? '')) pace = resolveTargetPace('easy', context);
  if (meters != null && seconds != null && pace == null && meters > 0) pace = Math.round((seconds / meters) * 1000);
  if (seconds != null && meters == null && pace != null) meters = Math.round((seconds / pace) * 1000);
  if (meters != null && seconds == null && pace != null) seconds = Math.round((meters / 1000) * pace);
  let computed = seconds != null && meters != null && pace != null;
  // A step at the athlete's easy heart rate ("hr easy") is run at about the easy pace: its time (or distance) is
  // estimated at that pace, as on the server (PlannedEstimateService). Its target stays heart rate (pace null), so
  // nothing shows or judges a pace (owner 2026-12-25: LONG·6×(1K@M+1K@E) counted 22 km over 24:12, "1:06 /km").
  if (pace == null && (seconds != null) !== (meters != null) && EASY_HEART_RATE.test(step.plannedNotes ?? '')) {
    const easy = resolveTargetPace('easy', context);
    if (easy) {
      if (meters == null && seconds != null) meters = Math.round((seconds / easy) * 1000);
      else if (seconds == null && meters != null) seconds = Math.round((meters / 1000) * easy);
      computed = true;
    }
  }
  // A warm-up or cool-down ended by the lap button has no length: its time is the club's standard one (20 and 10
  // minutes), and its distance is that time at its own pace, else the athlete's easy pace, as on the server (owner
  // 2026-12-18: the whole workout read 2:20:00 over 30.2 km, an average of 4:39). It stays not computed (an estimate).
  if (seconds == null && step.advancementType === 'lap_button_press') {
    const type = (step.stepType || '').toLowerCase();
    const openSeconds = type === 'warmup' ? OPEN_WARMUP_SECONDS : type === 'cooldown' ? OPEN_COOLDOWN_SECONDS : null;
    if (openSeconds != null) {
      seconds = openSeconds;
      const openPace = pace ?? resolveTargetPace('easy', context);
      if (meters == null && openPace) meters = Math.round((openSeconds / openPace) * 1000);
    }
  }
  return { seconds, meters, pace, computed };
}

export const OPEN_WARMUP_SECONDS = 20 * 60;
export const OPEN_COOLDOWN_SECONDS = 10 * 60;

/** One step; a repeat sums its children times the count (server: ResolveRepeat). */
export function estimateStep(step: WorkoutStep, context: AthletePaceContext): StepEstimate {
  if (!isRepeat(step)) return estimateLeaf(step, context);
  const count = repeatCount(step);
  const children = (step.children ?? []).map((child) => estimateStep(child, context));
  const seconds = children.reduce((sum, child) => sum + (child.seconds ?? 0), 0);
  const meters = children.reduce((sum, child) => sum + (child.meters ?? 0), 0);
  const totalSeconds = seconds > 0 ? seconds * count : null;
  const totalMeters = meters > 0 ? meters * count : null;
  const pace = totalSeconds != null && totalMeters != null ? Math.round((totalSeconds / totalMeters) * 1000) : null;
  const computed = children.every((child) => child.computed) && pace != null;
  return { seconds: totalSeconds, meters: totalMeters, pace, computed };
}

/** Leading warm-up steps, trailing cool-down steps, and the main part in between. */
export function splitWorkoutParts(steps: ReadonlyArray<WorkoutStep>): Record<WorkoutPart, WorkoutStep[]> {
  const type = (step: WorkoutStep) => (step.stepType || '').toLowerCase();
  let start = 0;
  while (start < steps.length && type(steps[start]) === 'warmup') start += 1;
  let end = steps.length;
  while (end > start && type(steps[end - 1]) === 'cooldown') end -= 1;
  return { warmup: steps.slice(0, start), main: steps.slice(start, end), cooldown: steps.slice(end) };
}

type Leaf = { step: WorkoutStep; count: number };

function runningLeaves(steps: ReadonlyArray<WorkoutStep>, count = 1): Leaf[] {
  return steps.flatMap((step) => {
    if (isRepeat(step)) return runningLeaves(step.children ?? [], count * repeatCount(step));
    return isRecovery(step) ? [] : [{ step, count }];
  });
}

export function estimatePart(steps: ReadonlyArray<WorkoutStep>, context: AthletePaceContext): PartEstimate | null {
  if (steps.length === 0) return null;
  const estimates = steps.map((step) => estimateStep(step, context));
  const seconds = estimates.reduce((sum, estimate) => sum + (estimate.seconds ?? 0), 0);
  const meters = estimates.reduce((sum, estimate) => sum + (estimate.meters ?? 0), 0);
  // The pace of the running only: 5×1 km at T with jog recoveries reads as T, not as a blend with the jog.
  const running = runningLeaves(steps).map(({ step, count }) => ({ estimate: estimateLeaf(step, context), count }));
  const complete = running.length > 0 && running.every(({ estimate }) => estimate.computed);
  const runSeconds = running.reduce((sum, { estimate, count }) => sum + (estimate.seconds ?? 0) * count, 0);
  const runMeters = running.reduce((sum, { estimate, count }) => sum + (estimate.meters ?? 0) * count, 0);
  const avgPace = complete && runMeters > 0 ? Math.round((runSeconds / runMeters) * 1000) : null;
  const workMeters = running.reduce((sum, { estimate, count }) => sum + (estimate.meters ?? ((estimate.seconds ?? 0) * 1000) / 300) * count, 0);
  const workSeconds = running.reduce((sum, { estimate, count }) => sum + (estimate.seconds ?? ((estimate.meters ?? 0) * 300) / 1000) * count, 0);
  return { seconds, meters, avgPace, workMeters: Math.round(workMeters), workSeconds: Math.round(workSeconds) };
}

/** The whole workout for one athlete, with its warm-up, main part and cool-down. */
export function estimateWorkoutForAthlete(steps: ReadonlyArray<WorkoutStep> | null | undefined, context: AthletePaceContext): WorkoutEstimate {
  const list = steps ?? [];
  const estimates = list.map((step) => estimateStep(step, context));
  const seconds = estimates.reduce((sum, estimate) => sum + (estimate.seconds ?? 0), 0);
  const meters = estimates.reduce((sum, estimate) => sum + (estimate.meters ?? 0), 0);
  const split = splitWorkoutParts(list);
  const parts = {
    warmup: estimatePart(split.warmup, context),
    main: estimatePart(split.main, context),
    cooldown: estimatePart(split.cooldown, context),
  };
  if (seconds <= 0 && meters <= 0) return { status: 'unavailable', seconds: null, meters: null, avgPace: null, parts };
  const complete = estimates.every((estimate) => estimate.computed);
  return {
    status: complete ? 'complete' : 'partial',
    seconds: Math.round(seconds),
    meters: Math.round(meters),
    avgPace: complete && seconds > 0 && meters > 0 ? Math.round((seconds / meters) * 1000) : null,
    parts,
  };
}

/** Low and high of the values that are known; null when none is. */
export function valueRange(values: ReadonlyArray<number | null | undefined>): { low: number; high: number } | null {
  const known = values.filter((value): value is number => value != null && Number.isFinite(value));
  if (known.length === 0) return null;
  return { low: Math.min(...known), high: Math.max(...known) };
}

/**
 * A workout's km for a group of athletes, each at their own paces (decided 2026-11-11): one number when they all
 * run the same ("10.0"), else slowest to fastest ("9.6–11.5"). Athletes without paces, or whose estimate is not
 * complete, are left out; empty when nobody is left.
 */
export function athletesKmText(steps: ReadonlyArray<WorkoutStep> | null | undefined, paces: ReadonlyArray<AthletePaceContext>): string {
  const range = valueRange(paces.filter((one) => one.anchors).map((one) => {
    const estimate = estimateWorkoutForAthlete(steps, one);
    return estimate.status === 'complete' && estimate.meters > 0 ? estimate.meters : null;
  }));
  if (!range) return '';
  const fmt = (meters: number) => (Math.round(meters / 100) / 10).toFixed(1);
  const low = fmt(range.low);
  const high = fmt(range.high);
  return low === high ? low : `${low}–${high}`;
}

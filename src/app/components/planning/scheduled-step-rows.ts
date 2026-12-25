// Pure helpers for the scheduled-workout screen (A5): steps as grouped rows ("5×(1.5 km + 90 sec rest)"
// is one row, not ten) and the watch state chip. Presentation only; nothing here is saved.
import { t } from '../../i18n/i18n.ts';
import { formatDurationUnits, formatPaceClock } from '../../utils/formatters.ts';
import type { AssignedWorkout, ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import { normalizeDeliveryStatus } from '../../utils/garminDelivery.ts';
import { normalizeExecutionStatus } from '../../api/execution-status.ts';
import { formatStepTypeTitle } from './step-labels.ts';
import { getStructureSegmentKind, type StructureSegmentKind } from './workout-structure.ts';
import { buildStructureSegments, classifyStepIntensity, structureLinkKey, type StepIntensity } from './builder-structure.ts';
import { buildStructureChapters, floatFeelOf, isStrideRepetition, nameRun } from './structure-motif.ts';
import { formatDuration } from './workout-step-utils.ts';

export type ScheduledStepRow = {
  key: string;
  kind: StructureSegmentKind;
  /** "Warmup" or "5× (1.5 km + 90 sec rest)". */
  title: string;
  /** "2 km · easy" or "Target pace · threshold"; '' when there is nothing to add. */
  subtitle: string;
  /** "5:30" (the pace clock; the unit is added by the screen); '' when the step has no resolved pace. */
  pace: string;
  /** Repeats only: how many times. */
  repeatCount: number | null;
  /** Repeats only: what one round is, "1.5 km + 90s rest". */
  repeatParts: string;
};

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function formatSeconds(totalSeconds: number): string {
  return formatDurationUnits(totalSeconds);
}

/** "1.5 km", "800 m", "90s", "5m", "2m30s"; '' when the step has no length (or ends on a lap press). */
export function formatStepExtent(step: Pick<ResolvedWorkoutStep, 'durationValue' | 'durationUnit' | 'advancementType'>): string {
  if (step.advancementType === 'lap_button_press') return t('Until the lap button is pressed');
  const value = Number(step.durationValue);
  if (!positive(value)) return '';
  const round = (n: number) => String(Math.round(n * 100) / 100);
  switch (step.durationUnit) {
    case 'km': return value >= 1 ? `${round(value)} ${t('km')}` : t('{value} m', { value: Math.round(value * 1000) });
    case 'meters': return value >= 1000 ? `${round(value / 1000)} ${t('km')}` : t('{value} m', { value: Math.round(value) });
    case 'seconds': return formatSeconds(value);
    case 'minutes': return formatSeconds(value * 60);
    default: return '';
  }
}

function isRepeat(step: ResolvedWorkoutStep) {
  return (step.stepType || '').trim().toLowerCase() === 'repeat';
}

/** One child of a repeat as it reads inside the brackets: "1.5 km" for a run, "90 sec rest" for a recovery. */
function groupPart(step: ResolvedWorkoutStep): string {
  if (isRepeat(step)) return repeatTitle(step);
  const extent = formatStepExtent(step) || formatStepTypeTitle(step.stepType);
  // A float (1m@medium) is running: its feel stands beside it, it is not a rest.
  return getStructureSegmentKind(step.stepType) === 'recovery' && !floatFeelOf(step) ? `${extent} ${t('Rest')}` : extent;
}

function repeatParts(step: ResolvedWorkoutStep): string {
  return (step.children ?? []).map(groupPart).filter(Boolean).join(' + ');
}

function repeatTitle(step: ResolvedWorkoutStep): string {
  const count = Math.max(1, Math.round(Number(step.repeatCount) || 1));
  return t('{count}× ({parts})', { count, parts: repeatParts(step) });
}

/**
 * A target run by feel ("fast", "medium"): the server resolves a pace behind it only to estimate time and distance,
 * so the athlete sees the word, never that pace as a target.
 */
export function isFeelTarget(step: Pick<ResolvedWorkoutStep, 'targetKind'>): boolean {
  return (step.targetKind || '').trim().toLowerCase() === 'effort_label';
}

function effortOf(step: ResolvedWorkoutStep): string {
  const label = (step.effortLabel || '').trim();
  return label && isFeelTarget(step) ? t(label) : label;
}

function paceOf(step: ResolvedWorkoutStep): string {
  return positive(step.resolvedPaceSecondsPerKm) && !isFeelTarget(step) ? formatPaceClock(step.resolvedPaceSecondsPerKm) : '';
}

/** The fastest paced work step inside a repeat; the group's target. */
function groupTarget(step: ResolvedWorkoutStep): ResolvedWorkoutStep | null {
  const work = (step.children ?? []).filter((child) => !isRepeat(child) && getStructureSegmentKind(child.stepType) === 'work' && positive(child.resolvedPaceSecondsPerKm));
  if (work.length === 0) return null;
  return work.reduce((best, child) => ((child.resolvedPaceSecondsPerKm ?? Infinity) < (best.resolvedPaceSecondsPerKm ?? Infinity) ? child : best));
}

/** Rows for the athlete: repeats collapse to one row with the pace of their work step. */
export function buildScheduledStepRows(steps: ReadonlyArray<ResolvedWorkoutStep>): ScheduledStepRow[] {
  return steps.map((step, index) => {
    const key = `${step.stepKey || 'step'}-${index}`;
    if (isRepeat(step)) {
      const target = groupTarget(step);
      return {
        key,
        kind: 'work' as const,
        title: repeatTitle(step),
        subtitle: [t('Target pace'), target ? effortOf(target) : ''].filter(Boolean).join(' · '),
        pace: target ? paceOf(target) : '',
        repeatCount: Math.max(1, Math.round(Number(step.repeatCount) || 1)),
        repeatParts: repeatParts(step),
      };
    }
    return {
      key,
      kind: getStructureSegmentKind(step.stepType),
      title: formatStepTypeTitle(step.stepType),
      subtitle: [formatStepExtent(step), effortOf(step)].filter(Boolean).join(' · '),
      pace: paceOf(step),
      repeatCount: null,
      repeatParts: '',
    };
  });
}

/** One line of the timeline: a step as the athlete runs it. */
export type StepChapterItem = {
  /** Shared with the step's blocks in the structure chart (see structureLinkKey). */
  linkKey: string;
  intensity: StepIntensity;
  /** "2 min", "35 sec rest", "1.5 km"; the step type when the step has no length. */
  text: string;
  /** "4:40" (the pace clock); '' without a resolved pace. */
  pace: string;
  /** The effort word ("fast") shown in place of a missing pace; '' when there is a pace or no effort. */
  effort: string;
  /** Main part only: the change from the previous paced step, "−5″" (faster) or "+20″" (slower); '' when none. */
  delta: string;
  /** The change makes this step faster. */
  faster: boolean;
};

/** A chapter of the workout: a single step (warm-up, cool-down) or a repeat set with one line per step of a round. */
export type StepChapter = {
  key: string;
  /** "Warmup", "Main part · 5 × 1.5 km", "Main part · Progression", "Strides", "Set". */
  title: string;
  /** Sets only: how many rounds. */
  repeatCount: number | null;
  /** Strides only: rounds × length, "4×100 m", shown in place of the rounds; '' otherwise. */
  strides: string;
  /** The set the chart's ruler calls the main set. */
  main: boolean;
  /** "50:00" for the whole chapter, "≈" when part of it has no pace; '' when unknown. */
  duration: string;
  items: StepChapterItem[];
  /** Main part only: "4.3 km, 4:37/km" for its running steps; '' when a running step has no pace. */
  estimate: string;
};

/** Seconds of one step with the athlete's resolved pace; null when a distance step has no pace. */
function stepSeconds(step: ResolvedWorkoutStep): number | null {
  if (step.advancementType === 'lap_button_press') return null;
  const value = Number(step.durationValue);
  if (!positive(value)) return null;
  switch (step.durationUnit) {
    case 'seconds': return value;
    case 'minutes': return value * 60;
    case 'meters': return positive(step.resolvedPaceSecondsPerKm) ? (value / 1000) * step.resolvedPaceSecondsPerKm : null;
    case 'km': return positive(step.resolvedPaceSecondsPerKm) ? value * step.resolvedPaceSecondsPerKm : null;
    default: return null;
  }
}

/** "4×100 m": the rounds and the length of one stride (the set's first running step). */
function stridesExtent(children: ReadonlyArray<ResolvedWorkoutStep>, rounds: number): string {
  const run = children.find((child) => !['recover', 'rest'].includes(child.stepType));
  const extent = run ? formatStepExtent(run) : '';
  return extent ? `${rounds}×${extent}` : String(rounds);
}

function chapterDuration(steps: ResolvedWorkoutStep[], rounds: number): string {
  const seconds = steps.map(stepSeconds);
  const known = seconds.reduce<number>((total, value) => total + (value ?? 0), 0) * rounds;
  if (known <= 0) return '';
  const text = formatDuration(known);
  return seconds.some((value) => value === null) ? `≈ ${text}` : text;
}

function chapterItem(step: ResolvedWorkoutStep, linkKey: string): StepChapterItem {
  const pace = paceOf(step);
  const effort = pace ? '' : effortOf(step);
  // A recovery with a pace or a feel beside it is running (1m beside "Medium"): the line shows its length only.
  const running = isRestStep(step) && Boolean(pace || effort);
  return {
    linkKey,
    intensity: classifyStepIntensity(step, { warmupCooldownAsEasy: true }),
    text: isRepeat(step) ? repeatTitle(step) : running ? formatStepExtent(step) || groupPart(step) : groupPart(step),
    pace,
    effort,
    delta: '',
    faster: false,
  };
}

const isRestStep = (step: ResolvedWorkoutStep) => getStructureSegmentKind(step.stepType) === 'recovery';

/** "5s", "65s", "2m5s": a pace difference in seconds. */
function formatPaceDelta(seconds: number): string {
  return formatDurationUnits(seconds);
}

/** Each running step of a main part against the paced running step before it: "−5″" faster, "+20″" slower. */
function withDeltas(steps: ResolvedWorkoutStep[], items: StepChapterItem[]): StepChapterItem[] {
  let previous: number | null = null;
  return items.map((item, index) => {
    const step = steps[index];
    const pace = step.resolvedPaceSecondsPerKm;
    if (isRestStep(step) || !positive(pace) || isFeelTarget(step)) return item;
    const before = previous;
    previous = pace;
    const diff = before == null ? 0 : Math.round(pace - before);
    if (diff === 0) return item;
    return { ...item, delta: `${diff < 0 ? '−' : '+'}${formatPaceDelta(Math.abs(diff))}`, faster: diff < 0 };
  });
}

/** Metres of one step: its distance, or its time at the resolved pace; null when neither is known. */
function stepMeters(step: ResolvedWorkoutStep): number | null {
  const value = Number(step.durationValue);
  if (step.advancementType === 'lap_button_press' || !positive(value)) return null;
  if (step.durationUnit === 'meters') return value;
  if (step.durationUnit === 'km') return value * 1000;
  const seconds = stepSeconds(step);
  return seconds != null && positive(step.resolvedPaceSecondsPerKm) ? (seconds / step.resolvedPaceSecondsPerKm) * 1000 : null;
}

/** Metres and seconds of the running steps of a main part (rests left out); null when one has no pace. */
export function measureMainPart(steps: ReadonlyArray<ResolvedWorkoutStep>, rounds: number): { meters: number; seconds: number } | null {
  const running = steps.filter((step) => !isRepeat(step) && !isRestStep(step));
  if (running.length === 0) return null;
  let meters = 0;
  let seconds = 0;
  for (const step of running) {
    const stepDistance = stepMeters(step);
    const stepTime = stepSeconds(step);
    if (stepDistance == null || stepTime == null) return null;
    meters += stepDistance * rounds;
    seconds += stepTime * rounds;
  }
  return meters > 0 ? { meters, seconds } : null;
}

/** "4.3 km, 4:37/km" for the running steps of a main part (rests left out); '' when one has no pace. */
export function estimateMainPart(steps: ReadonlyArray<ResolvedWorkoutStep>, rounds: number): string {
  const measure = measureMainPart(steps, rounds);
  if (!measure) return '';
  // Run by feel: an estimated distance only (≈), the pace behind the effort word is not a target.
  if (steps.some((step) => !isRepeat(step) && !isRestStep(step) && isFeelTarget(step))) return `≈ ${(measure.meters / 1000).toFixed(1)} ${t('km')}`;
  return t('{distance} km, {pace}/km', { distance: (measure.meters / 1000).toFixed(1), pace: formatPaceClock(measure.seconds / (measure.meters / 1000)) });
}

export type MainPartPace = {
  /** Average pace of the main part's running steps, rests left out (a whole tempo, a whole progression). */
  paceSecondsPerKm: number;
  /** Running time of the main part, for its share of the session. */
  seconds: number;
  /** The pace letter all its running steps share ("I", "T"); '' when they differ. */
  label: string;
};

/**
 * The ring of a quality workout: the average pace of its main part. null for an easy, long or strides-only run
 * (a main part with no hard running step) and when a running step of the main part has no pace.
 */
export function findMainPartPace(steps: ReadonlyArray<ResolvedWorkoutStep>): MainPartPace | null {
  const list = [...steps];
  const segments = buildStructureSegments(list);
  const main = buildStructureChapters(segments).find((chapter) => chapter.main);
  if (!main) return null;
  const members = new Set(main.members);
  const hard = segments.some((segment) => (members.has(segment.key) || (segment.groupKey && members.has(segment.groupKey))) && segment.intensity === 'hard');
  if (!hard) return null;
  const mainSteps = mainPartSteps(list, main.key, new Set(main.linkKeys));
  if (!mainSteps) return null;
  // A main part run by feel has no target pace to show.
  if (mainSteps.steps.some((step) => !isRepeat(step) && !isRestStep(step) && isFeelTarget(step))) return null;
  const measure = measureMainPart(mainSteps.steps, mainSteps.rounds);
  if (!measure) return null;
  const labels = new Set(mainSteps.steps.filter((step) => !isRepeat(step) && !isRestStep(step)).map((step) => (step.effortLabel || '').trim()));
  return {
    paceSecondsPerKm: measure.seconds / (measure.meters / 1000),
    seconds: measure.seconds,
    label: labels.size === 1 ? [...labels][0] : '',
  };
}

/** The steps the main chapter is made of: a set's round (with its count), a progression's stretch, or one step. */
function mainPartSteps(list: ResolvedWorkoutStep[], mainKey: string, linkKeys: Set<string>): { steps: ResolvedWorkoutStep[]; rounds: number } | null {
  const keyOf = (step: ResolvedWorkoutStep) => step.stepKey || `step-${list.indexOf(step)}`;
  const own = list.find((step) => keyOf(step) === mainKey);
  if (own && isRepeat(own)) return { steps: own.children ?? [], rounds: Math.max(1, Math.round(Number(own.repeatCount) || 1)) };
  if (own) return { steps: [own], rounds: 1 };
  const run = list.filter((step) => linkKeys.has(keyOf(step)));
  return run.length > 0 ? { steps: run, rounds: 1 } : null;
}

/**
 * A main part written step by step, by its shape: consecutive steps of one length join ("12 km + 4 × 1.6 km",
 * the paces may differ). More than three parts, or a step without a length, falls back to "5 segments".
 */
function runShape(running: ResolvedWorkoutStep[]): string {
  const parts: { extent: string; count: number }[] = [];
  for (const step of running) {
    const extent = formatStepExtent(step);
    if (!extent) return t('{count} segments', { count: running.length });
    const last = parts[parts.length - 1];
    if (last?.extent === extent) last.count += 1;
    else parts.push({ extent, count: 1 });
  }
  if (parts.length === 0 || parts.length > 3) return t('{count} segments', { count: running.length });
  return parts.map((part) => (part.count > 1 ? `${part.count} × ${part.extent}` : part.extent)).join(' + ');
}

/**
 * The workout as chapters for the step timeline (L2): every step of a set gets its own line with its own pace,
 * so a fartlek's 4:40 / 4:50 / 4:20 / 5:10 and a 27-second stride are all visible. Keys match the structure chart.
 */
export function buildStepChapters(steps: ReadonlyArray<ResolvedWorkoutStep>): StepChapter[] {
  const list = [...steps];
  const main = buildStructureChapters(buildStructureSegments(list)).find((chapter) => chapter.main);
  // Without a set, the main part is a stretch of steps (a progression): they become one chapter.
  const runKeys = main && main.members.length > 1 ? new Set(main.linkKeys) : null;
  const chapters: StepChapter[] = [];
  list.forEach((step, index) => {
    const key = step.stepKey || `step-${index}`;
    if (runKeys?.has(key)) {
      const run = list.filter((candidate, candidateIndex) => runKeys.has(candidate.stepKey || `step-${candidateIndex}`));
      if (run[0] !== step) return;
      const items = run.map((member) => chapterItem(member, member.stepKey || `step-${list.indexOf(member)}`));
      // Named by its running steps only (the rests between them have no pace or a walk's), like the chart's label;
      // a stretch that is neither a progression nor steady is named by its shape ("12 km + 4 × 1.6 km"), never
      // "Main part" a second time.
      const running = run.filter((member) => !isRestStep(member));
      const named = nameRun(running.map((member) => member.resolvedPaceSecondsPerKm), runShape(running));
      chapters.push({
        key: main?.key ?? key,
        title: `${t('Main part')} · ${named}`,
        repeatCount: null,
        strides: '',
        main: true,
        duration: chapterDuration(run, 1),
        items: withDeltas(run, items),
        estimate: estimateMainPart(run, 1),
      });
      return;
    }
    if (isRepeat(step)) {
      const children = step.children ?? [];
      const rounds = Math.max(1, Math.round(Number(step.repeatCount) || 1));
      const isMain = key === main?.key;
      const items = children.map((child, childIndex) => chapterItem(child, structureLinkKey(key, child.stepKey || String(childIndex))));
      chapters.push({
        key,
        title: isMain ? `${t('Main part')} · ${main?.label ?? ''}` : isStrideRepetition(children) ? t('Strides') : t('Set'),
        repeatCount: rounds,
        strides: !isMain && isStrideRepetition(children) ? stridesExtent(children, rounds) : '',
        main: isMain,
        duration: chapterDuration(children, rounds),
        items: isMain ? withDeltas(children, items) : items,
        estimate: isMain ? estimateMainPart(children, rounds) : '',
      });
      return;
    }
    // A steady main part (TMPO·20K@M) is one step, and still the main part, never "Run" (owner 2026-12-25).
    const isMainStep = key === main?.key && list.some((other) => /^(warmup|cooldown)$/i.test((other.stepType || '').trim()));
    chapters.push({
      key,
      title: isMainStep ? [t('Main part'), formatStepExtent(step)].filter(Boolean).join(' · ') : formatStepTypeTitle(step.stepType),
      repeatCount: null,
      strides: '',
      main: key === main?.key,
      duration: chapterDuration([step], 1),
      items: [chapterItem(step, key)],
      estimate: key === main?.key ? estimateMainPart([step], 1) : '',
    });
  });
  return chapters;
}

export type WatchState = 'not_sent' | 'sent' | 'on_watch';

/**
 * Where the workout is relative to the athlete's watch, for the chip at the top of the screen.
 * "On watch" only when the run came back from the watch workout (the watch really had it);
 * "Sent" is Garmin accepting it, which reaches the watch on its next sync. Null when it no longer matters.
 */
export function resolveWatchState(workout: Pick<AssignedWorkout, 'deliveryStatus' | 'status' | 'executionStatus' | 'activityMatchSource'>): WatchState | null {
  const executionStatus = normalizeExecutionStatus(workout.executionStatus);
  if ((workout.status || '').trim().toLowerCase() === 'cancelled' || executionStatus === 'cancelled') return null;
  if (workout.activityMatchSource === 'fit_workout') return 'on_watch';
  const state = normalizeDeliveryStatus(workout.deliveryStatus);
  if (state === 'completed') return 'on_watch';
  if (state === 'sent') return 'sent';
  if (state === 'not_sent' || state === 'sending' || state === 'failed') return 'not_sent';
  return null;
}

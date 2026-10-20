// Pure helpers for the scheduled-workout screen (A5): steps as grouped rows ("5×(1.5 km + 90 sec rest)"
// is one row, not ten) and the watch state chip. Presentation only; nothing here is saved.
import { t } from '../../i18n/i18n.ts';
import { formatPaceClock } from '../../utils/formatters.ts';
import type { AssignedWorkout, ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import { normalizeDeliveryStatus } from '../../utils/garminDelivery.ts';
import { normalizeExecutionStatus } from '../../api/execution-status.ts';
import { formatStepTypeTitle } from './step-labels.ts';
import { getStructureSegmentKind, type StructureSegmentKind } from './workout-structure.ts';
import { buildStructureSegments, classifyStepIntensity, structureLinkKey, type StepIntensity } from './builder-structure.ts';
import { buildStructureChapters, isStrideRepetition } from './structure-motif.ts';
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
  /** Repeats only: what one round is, "1.5 km + 90 sec rest". */
  repeatParts: string;
};

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

function formatSeconds(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  if (seconds < 120 && seconds % 60 !== 0) return t('{seconds} sec', { seconds });
  if (seconds % 60 === 0) return t('{value} min', { value: seconds / 60 });
  const minutes = Math.floor(seconds / 60);
  return t('{value} min', { value: `${minutes}:${String(seconds % 60).padStart(2, '0')}` });
}

/** "1.5 km", "800 m", "90 sec", "5 min", "2:30 min"; '' when the step has no length (or ends on a lap press). */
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
  return getStructureSegmentKind(step.stepType) === 'recovery' ? `${extent} ${t('Rest')}` : extent;
}

function repeatParts(step: ResolvedWorkoutStep): string {
  return (step.children ?? []).map(groupPart).filter(Boolean).join(' + ');
}

function repeatTitle(step: ResolvedWorkoutStep): string {
  const count = Math.max(1, Math.round(Number(step.repeatCount) || 1));
  return t('{count}× ({parts})', { count, parts: repeatParts(step) });
}

function effortOf(step: ResolvedWorkoutStep): string {
  return (step.effortLabel || '').trim();
}

function paceOf(step: ResolvedWorkoutStep): string {
  return positive(step.resolvedPaceSecondsPerKm) ? formatPaceClock(step.resolvedPaceSecondsPerKm) : '';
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
};

/** A chapter of the workout: a single step (warm-up, cool-down) or a repeat set with one line per step of a round. */
export type StepChapter = {
  key: string;
  /** "Warmup", "Main set", "Set". */
  title: string;
  /** Sets only: how many rounds. */
  repeatCount: number | null;
  /** The set the chart's ruler calls the main set. */
  main: boolean;
  /** "50:00" for the whole chapter, "≈" when part of it has no pace; '' when unknown. */
  duration: string;
  items: StepChapterItem[];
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

function chapterDuration(steps: ResolvedWorkoutStep[], rounds: number): string {
  const seconds = steps.map(stepSeconds);
  const known = seconds.reduce<number>((total, value) => total + (value ?? 0), 0) * rounds;
  if (known <= 0) return '';
  const text = formatDuration(known);
  return seconds.some((value) => value === null) ? `≈ ${text}` : text;
}

function chapterItem(step: ResolvedWorkoutStep, linkKey: string): StepChapterItem {
  const pace = paceOf(step);
  return {
    linkKey,
    intensity: classifyStepIntensity(step, { warmupCooldownAsEasy: true }),
    text: isRepeat(step) ? repeatTitle(step) : groupPart(step),
    pace,
    effort: pace ? '' : effortOf(step),
  };
}

/**
 * The workout as chapters for the step timeline (L2): every step of a set gets its own line with its own pace,
 * so a fartlek's 4:40 / 4:50 / 4:20 / 5:10 and a 27-second stride are all visible. Keys match the structure chart.
 */
export function buildStepChapters(steps: ReadonlyArray<ResolvedWorkoutStep>): StepChapter[] {
  const list = [...steps];
  const mainKey = buildStructureChapters(buildStructureSegments(list)).find((chapter) => chapter.main)?.key;
  return list.map((step, index) => {
    const key = step.stepKey || `step-${index}`;
    if (isRepeat(step)) {
      const children = step.children ?? [];
      const rounds = Math.max(1, Math.round(Number(step.repeatCount) || 1));
      return {
        key,
        title: key === mainKey ? t('Main set') : isStrideRepetition(children) ? t('Strides') : t('Set'),
        repeatCount: rounds,
        main: key === mainKey,
        duration: chapterDuration(children, rounds),
        items: children.map((child, childIndex) => chapterItem(child, structureLinkKey(key, child.stepKey || String(childIndex)))),
      };
    }
    return {
      key,
      title: formatStepTypeTitle(step.stepType),
      repeatCount: null,
      main: false,
      duration: chapterDuration([step], 1),
      items: [chapterItem(step, key)],
    };
  });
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

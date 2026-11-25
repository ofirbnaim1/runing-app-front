// The dynamic warm-up drills: what they are and where the chapter stands in a planned workout.
// Display only: the drills are never part of the workout's steps, code, distance, time or score. Pure, no React.
import { tk } from '../../i18n/i18n.ts';
import type { AssignedWorkout, ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import { normalizeExecutionStatus } from '../../api/execution-status.ts';
import { isRaceDayAssignment } from '../coach-board/race-plan.ts';
import { isKeyByDefault } from './key-session.ts';
import { isStrideRepetition } from './structure-motif.ts';
import { stepMeters, type StepChapter } from './scheduled-step-rows.ts';

/** Player files (public/dyn); scripts/dynamic-warmup builds them. A new version folder reaches phones that hold the old one. */
export const DYN_BASE = 'dyn/v1/';

export type Drill = { id: string; name: string; part: string; dose: string; cue: string };

/** The full list, in the order it is done: from the head down, on the spot first and then on the move. */
export const DRILLS: readonly Drill[] = [
  { id: 'head', name: tk('Head circles'), part: tk('Neck'), dose: tk('3 each way'), cue: tk('A slow full circle, shoulders stay down') },
  { id: 'armf', name: tk('Arm circles forward'), part: tk('Shoulders and arms'), dose: tk('10 circles'), cue: tk('Straight arms, a big circle, tall back') },
  { id: 'armb', name: tk('Arm circles backward'), part: tk('Shoulders and arms'), dose: tk('10 circles'), cue: tk('The same circle the other way, chest open') },
  { id: 'hip', name: tk('Hip circles'), part: tk('Pelvis'), dose: tk('5 each way'), cue: tk('Hands on the waist, only the pelvis draws a circle') },
  { id: 'ankle', name: tk('Ankle circles'), part: tk('Ankle'), dose: tk('10 each leg'), cue: tk('The foot draws a full circle in the air, then switch legs') },
  { id: 'swing', name: tk('Leg swings'), part: tk('Hip joint'), dose: tk('10 each leg'), cue: tk('Tall steady body, the leg crosses in front and swings out, then switch') },
  { id: 'knees', name: tk('Knees to chest'), part: tk('Thigh and knee'), dose: tk('10 each leg'), cue: tk('Running forward, the knee rises to waist height, tall back') },
  { id: 'butt', name: tk('Butt kicks'), part: tk('Hamstring'), dose: tk('10 each leg'), cue: tk('Running forward, heel to the seat, knees point down') },
  { id: 'askip', name: tk('A-Skip'), part: tk('Hip flexors and calf'), dose: tk('10 each leg'), cue: tk('Knee to pelvis height, toes pulled up, a small hop on the standing leg') },
  { id: 'bskip', name: tk('B-Skip'), part: tk('Hip flexors and hamstring'), dose: tk('10 each leg'), cue: tk('Like A-Skip, then the shin opens forward and the leg is pulled down and back') },
];

/** Before an easy or long run: four drills, without the advanced skips. */
const SHORT_IDS = ['hip', 'ankle', 'swing', 'knees'];

export type DynamicWarmupKind = 'full' | 'short';

export function drillsOf(kind: DynamicWarmupKind): readonly Drill[] {
  return kind === 'full' ? DRILLS : DRILLS.filter((drill) => SHORT_IDS.includes(drill.id));
}

/** Rounded up: the drills with both sides and the switch between them. */
export const DYNAMIC_WARMUP_MINUTES: Record<DynamicWarmupKind, number> = { full: 6, short: 2 };

/** A race of this length starts slowly enough to be its own warm-up. */
export const LONG_RACE_METERS = 25_000;

export type DynamicWarmupPlacement = { kind: DynamicWarmupKind; /** The chapter stands before this one. */ beforeChapter: number };

type Workout = Pick<AssignedWorkout, 'status' | 'workoutType' | 'code' | 'garminActivityId' | 'resolvedSteps'> & { executionStatus?: unknown };

const typeOf = (step: ResolvedWorkoutStep) => (step.stepType || '').trim().toLowerCase();

/** Metres of the race itself: warm-up, Strides and cool-down left out. */
function raceMeters(steps: ReadonlyArray<ResolvedWorkoutStep>): number {
  return steps.reduce((total, step) => {
    if (['warmup', 'cooldown'].includes(typeOf(step))) return total;
    const children = step.children ?? [];
    if (typeOf(step) !== 'repeat') return total + (stepMeters(step) ?? 0);
    return isStrideRepetition(children) ? total : total + raceMeters(children) * Math.max(1, Math.round(Number(step.repeatCount) || 1));
  }, 0);
}

/**
 * Where the drills stand in a workout that is still to be run; null when they do not show.
 * A workout with a warm-up and a main part: the whole list between the warm-up and Strides (the main part without
 * Strides). Easy, long, recovery and run-walk: the short list before setting off. A race: the whole list after its
 * warm-up; none without a warm-up or from 25 km up.
 */
export function placeDynamicWarmup(workout: Workout, chapters: ReadonlyArray<StepChapter>): DynamicWarmupPlacement | null {
  const status = (workout.status || '').trim().toLowerCase();
  const execution = normalizeExecutionStatus(workout.executionStatus);
  if (chapters.length === 0 || ['cancelled', 'completed'].includes(status) || workout.garminActivityId?.trim()) return null;
  if (execution && execution !== 'planned') return null;

  const steps = workout.resolvedSteps;
  const warmsUp = steps.length > 1 && typeOf(steps[0]) === 'warmup';
  const strides = chapters.findIndex((chapter) => chapter.strides);
  const main = chapters.findIndex((chapter) => chapter.main);
  const fast = [strides, main].filter((index) => index > 0);
  const afterWarmup = fast.length > 0 ? Math.min(...fast) : 1;

  if (isRaceDayAssignment(workout)) {
    return warmsUp && raceMeters(steps) < LONG_RACE_METERS ? { kind: 'full', beforeChapter: afterWarmup } : null;
  }
  const long = (workout.workoutType ?? '').trim() === 'long' || (workout.code ?? '').trim().toUpperCase().startsWith('LONG');
  if (warmsUp && !long && isKeyByDefault(workout.workoutType, workout.code)) return { kind: 'full', beforeChapter: afterWarmup };
  return { kind: 'short', beforeChapter: 0 };
}

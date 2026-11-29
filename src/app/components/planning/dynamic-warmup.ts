// The dynamic warm-up drills: what they are and where the chapter stands in a planned workout.
// Display only: the drills are never part of the workout's steps, code, distance, time or score. Pure, no React.
import { tk } from '../../i18n/i18n.ts';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import type { StepChapter } from './scheduled-step-rows.ts';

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
  { id: 'swing', name: tk('Leg swings forward and back'), part: tk('Hip joint'), dose: tk('10 each leg'), cue: tk('Tall steady body, the leg swings forward and back, then switch') },
  { id: 'swingSide', name: tk('Leg swings side to side'), part: tk('Sides of the hip'), dose: tk('10 each leg'), cue: tk('Hands on a pole, the leg moves side to side in front of the body, pelvis level') },
  { id: 'lunge', name: tk('Walking lunge with a twist'), part: tk('Glutes and thighs'), dose: tk('5 each leg'), cue: tk('A long step forward, the back knee sinks toward the floor, torso and arms turn to the front leg') },
  { id: 'knees', name: tk('Knees to chest'), part: tk('Thigh and knee'), dose: tk('10 each leg'), cue: tk('Running forward, the knee rises to waist height, tall back') },
  { id: 'butt', name: tk('Butt kicks'), part: tk('Hamstring'), dose: tk('10 each leg'), cue: tk('Running forward, heel to the seat') },
  { id: 'askip', name: tk('A-Skip'), part: tk('Hip flexors and calf'), dose: tk('10 each leg'), cue: tk('Knee to pelvis height, toes pulled up, a small hop on the standing leg') },
  { id: 'bskip', name: tk('B-Skip'), part: tk('Hip flexors and hamstring'), dose: tk('10 each leg'), cue: tk('Like A-Skip, then the shin opens forward and the leg is pulled down and back') },
];

/** Rounded up: the drills with both sides and the switch between them. */
export const DYNAMIC_WARMUP_MINUTES = 8;

const warmsUp = (step: ResolvedWorkoutStep): boolean => (step.stepType || '').trim().toLowerCase() === 'warmup' || (step.children ?? []).some(warmsUp);

/** The workout has a warm-up block, so its step list shows the drills. */
export const hasDynamicWarmup = (steps: ReadonlyArray<ResolvedWorkoutStep> | null | undefined): boolean => (steps ?? []).some(warmsUp);

/**
 * The chapter the drills stand right after: the warm-up (its last block when it has several in a row), or the Strides
 * that follow it (he asked 2026-11-29: חימום → Strides → חימום דינמי → main part). Every workout with a warm-up block
 * has the whole list, of any type; a workout without one has none (null).
 */
export function dynamicWarmupAfter(steps: ReadonlyArray<ResolvedWorkoutStep>, chapters: ReadonlyArray<StepChapter>): number | null {
  const first = steps.findIndex(warmsUp);
  if (first < 0) return null;
  let last = first;
  while (last + 1 < steps.length && warmsUp(steps[last + 1])) last += 1;
  const key = steps[last].stepKey || `step-${last}`;
  let index = chapters.findIndex((chapter) => chapter.key === key);
  if (index < 0) return null;
  while (chapters[index + 1]?.strides) index += 1;
  return index;
}

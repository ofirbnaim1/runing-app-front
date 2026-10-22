import type { WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts.ts';
import { hasFixedPace } from './convert-relative.ts';

// E8 "Clean up the Library": near-identical workouts (the same steps, whatever their names or targets) and
// workouts with a fixed pace, which do not adapt to each athlete.

function durationPart(step: WorkoutStep): string {
  if (step.advancementType === 'lap_button_press') return 'lap';
  const value = Number(step.durationValue ?? 0);
  if (step.durationKind === 'distance') return `m${Math.round(step.durationUnit === 'km' ? value * 1000 : value)}`;
  if (step.durationKind === 'time') return `s${Math.round(step.durationUnit === 'minutes' ? value * 60 : value)}`;
  return step.durationKind || 'open';
}

/** The shape of the workout: step types, lengths and repeats. Names, codes and targets are left out. */
export function structureSignature(steps: ReadonlyArray<WorkoutStep> | null | undefined): string {
  return (steps ?? [])
    .map((step) => (step.stepType === 'repeat'
      ? `${step.repeatCount ?? 1}x(${structureSignature(step.children)})`
      : `${step.stepType}:${durationPart(step)}`))
    .join(',');
}

/** Groups of two or more Library workouts with the same steps, most recently edited first in each. */
export function findNearDuplicates(templates: ReadonlyArray<WorkoutTemplate>): WorkoutTemplate[][] {
  const groups = new Map<string, WorkoutTemplate[]>();
  for (const template of templates) {
    const signature = structureSignature(template.steps);
    if (!signature) continue;
    groups.set(signature, [...(groups.get(signature) ?? []), template]);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) => [...group].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')))
    .sort((a, b) => b.length - a.length || a[0].name.localeCompare(b[0].name));
}

/** Library workouts with at least one fixed-pace step. */
export function findFixedPaceTemplates(templates: ReadonlyArray<WorkoutTemplate>): WorkoutTemplate[] {
  return templates.filter((template) => hasFixedPace(template.steps));
}

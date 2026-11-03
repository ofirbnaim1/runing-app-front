// Form state of the workout builder, shared by the Library (edit a library workout) and the per-athlete
// edit ("edit for this workout"). Pure, no React.

import type { AssignedWorkout, WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { generateStepKey } from './workout-step-utils.ts';
import { blocksToSteps, defaultBlocks } from './workout-blocks.ts';
import { generateWorkoutCode, liveWorkoutCode, normalizeWorkoutType, resolveCodeType, workoutTypePrefix } from './workout-code.ts';

export type WorkoutBuilderValue = {
  name: string;
  /** One of the workout types, or '' for a library workout made before types existed. */
  workoutType: string;
  /** One of the coach's folder ids, or '' (unfiled). */
  folderId: string;
  /** The code the coach typed; only used while `codeManual` is true. */
  code: string;
  /** True once the coach overrides the suggestion; the code then stops following the steps. */
  codeManual: boolean;
  description: string;
  notes: string;
  steps: WorkoutStep[];
};

export function createDefaultStep(): WorkoutStep {
  return {
    stepKey: generateStepKey('run'),
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'time',
    durationValue: 60,
    durationUnit: 'seconds',
    plannedNotes: '',
    repeatCount: null,
    children: [],
  };
}

/** A blank workout, filed in `folderId` (e.g. the folder open in the library) or unfiled. */
export function emptyBuilderValue(folderId = ''): WorkoutBuilderValue {
  return {
    name: '',
    workoutType: '',
    folderId,
    code: '',
    codeManual: false,
    description: '',
    notes: '',
    steps: blocksToSteps(defaultBlocks()),
  };
}

/** Plan fields only: an assignment's resolved steps also carry per-athlete resolution the server recomputes. */
export function toPlanSteps(steps: ReadonlyArray<WorkoutStep>): WorkoutStep[] {
  return (steps ?? []).map((step) => ({
    stepKey: generateStepKey(step.stepType),
    stepType: step.stepType,
    advancementType: step.advancementType,
    durationKind: step.durationKind,
    durationValue: step.durationValue,
    durationUnit: step.durationUnit,
    plannedNotes: step.plannedNotes,
    repeatCount: step.repeatCount,
    children: toPlanSteps(step.children ?? []),
  }));
}

type Contentful = {
  name: string;
  notes: string;
  description?: string;
  workoutType?: string;
  code?: string;
  folderId?: string;
  steps: WorkoutStep[];
};

function fromContent(source: Contentful): WorkoutBuilderValue {
  // A merged type (threshold) opens as its new one (tempo).
  const workoutType = normalizeWorkoutType(source.workoutType);
  const code = (source.code ?? '').trim();
  return {
    name: source.name,
    workoutType,
    folderId: source.folderId ?? '',
    code,
    // A stored code that differs from what the steps would suggest was typed by the coach: keep it.
    codeManual: code !== '' && liveWorkoutCode({ ...source, code }) !== generateWorkoutCode(workoutType, source.steps, source.name),
    description: source.description ?? '',
    notes: source.notes ?? '',
    steps: toPlanSteps(source.steps),
  };
}

export function builderValueFromTemplate(template: WorkoutTemplate): WorkoutBuilderValue {
  return fromContent(template);
}

/** The assignment's own copy, as the athlete has it (resolved steps carry the plan fields the editor uses). */
export function builderValueFromAssignment(assignment: AssignedWorkout): WorkoutBuilderValue {
  return fromContent({ ...assignment, folderId: '', steps: assignment.resolvedSteps as WorkoutStep[] });
}

/** What gets saved: the typed code while overriding, otherwise the suggestion for the current steps. */
export function resolveBuilderCode(value: Pick<WorkoutBuilderValue, 'workoutType' | 'steps' | 'code' | 'codeManual'> & { name?: string }): string {
  if (value.codeManual) return value.code.trim();
  return generateWorkoutCode(value.workoutType, value.steps, value.name);
}

/** The type and the folder are independent: changing one leaves the other alone. */
export function applyTypeChange(value: WorkoutBuilderValue, workoutType: string): WorkoutBuilderValue {
  return { ...value, workoutType };
}

export function applyFolderChange(value: WorkoutBuilderValue, folderId: string): WorkoutBuilderValue {
  return { ...value, folderId };
}

/** Typing a code overrides the suggestion; clearing it hands control back to the steps. */
export function applyCodeInput(value: WorkoutBuilderValue, code: string): WorkoutBuilderValue {
  return { ...value, code, codeManual: code.trim() !== '' };
}

/**
 * Name offered while the name is empty: the code itself, `TYPE·main block·total`, e.g. "INTV·5×(1.5K+90s)·~8.9KM".
 * Empty when the type or the main block is unknown (then the coach names it).
 */
export function suggestWorkoutName(value: Pick<WorkoutBuilderValue, 'workoutType' | 'steps'> & { name?: string }): string {
  const type = resolveCodeType(value.workoutType, value.name, value.steps);
  const code = generateWorkoutCode(value.workoutType, value.steps, value.name);
  // Without a known type, or with nothing after the prefix, there is nothing to name it by.
  if (type === 'other' || code === workoutTypePrefix(type)) return '';
  return code;
}

/** The typed name, else the suggestion from the main block. */
export function resolveBuilderName(value: Pick<WorkoutBuilderValue, 'name' | 'workoutType' | 'steps'>): string {
  return value.name.trim() || suggestWorkoutName(value);
}

/** The server's limit on a workout name (the name also goes to the watch); the code is internal and allows 200. */
export const WORKOUT_NAME_MAX_LENGTH = 120;

export function validateBuilderValue(value: Pick<WorkoutBuilderValue, 'name' | 'steps'> & { workoutType?: string }): string | null {
  const name = resolveBuilderName({ workoutType: '', ...value });
  if (!name) return t('Workout name is required.');
  if (name.length > WORKOUT_NAME_MAX_LENGTH) return t('The workout name is too long: {count} characters, up to {max}.', { count: name.length, max: WORKOUT_NAME_MAX_LENGTH });
  if (!value.steps || value.steps.length === 0) return t('At least one step is required.');
  return null;
}

/** Name offered for "also save to the library" from an athlete's edited workout. */
export function suggestLibraryCopyName(name: string): string {
  const base = name.trim();
  return base ? t('{name} (customized)', { name: base }) : '';
}

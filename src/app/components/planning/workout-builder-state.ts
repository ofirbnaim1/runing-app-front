// Form state of the workout builder, shared by the Library (edit a library workout) and the per-athlete
// edit ("edit for this workout"). Pure, no React.

import type { AssignedWorkout, WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { systemFolderIdFor, typeForFolderChange } from './library-folders.ts';
import { generateStepKey } from './workout-step-utils.ts';
import { generateWorkoutCode, isWorkoutType } from './workout-code.ts';

export type WorkoutBuilderValue = {
  name: string;
  /** One of the workout types, or '' for a library workout made before types existed. */
  workoutType: string;
  /** `sys:<type>`, a custom folder id, or '' (unfiled). */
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

/** A blank workout; `folderId` (e.g. the folder open in the library) decides the starting type. */
export function emptyBuilderValue(folderId = ''): WorkoutBuilderValue {
  const folderType = folderId.startsWith('sys:') ? folderId.slice(4) : '';
  const workoutType = isWorkoutType(folderType) ? folderType : 'other';
  return {
    name: '',
    workoutType,
    folderId: folderId || systemFolderIdFor(workoutType),
    code: '',
    codeManual: false,
    description: '',
    notes: '',
    steps: [createDefaultStep()],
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
  const workoutType = isWorkoutType(source.workoutType) ? source.workoutType : '';
  const code = (source.code ?? '').trim();
  return {
    name: source.name,
    workoutType,
    folderId: source.folderId ?? '',
    code,
    // A stored code that differs from what the steps would suggest was typed by the coach: keep it.
    codeManual: code !== '' && code !== generateWorkoutCode(workoutType, source.steps, source.name),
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

/** Changing the type moves a system (or missing) folder with it; a custom folder stays. */
export function applyTypeChange(value: WorkoutBuilderValue, workoutType: string): WorkoutBuilderValue {
  const followsType = value.folderId === '' || value.folderId.startsWith('sys:');
  return {
    ...value,
    workoutType,
    folderId: followsType ? systemFolderIdFor(workoutType) : value.folderId,
  };
}

/** Choosing a system folder also sets its type; a custom folder keeps the type. */
export function applyFolderChange(value: WorkoutBuilderValue, folderId: string): WorkoutBuilderValue {
  return { ...value, folderId, workoutType: typeForFolderChange(folderId, value.workoutType) };
}

/** Typing a code overrides the suggestion; clearing it hands control back to the steps. */
export function applyCodeInput(value: WorkoutBuilderValue, code: string): WorkoutBuilderValue {
  return { ...value, code, codeManual: code.trim() !== '' };
}

export function validateBuilderValue(value: Pick<WorkoutBuilderValue, 'name' | 'steps'>): string | null {
  if (!value.name.trim()) return t('Workout name is required.');
  if (!value.steps || value.steps.length === 0) return t('At least one step is required.');
  return null;
}

/** Name offered for "also save to the library" from an athlete's edited workout. */
export function suggestLibraryCopyName(name: string): string {
  const base = name.trim();
  return base ? t('{name} (customized)', { name: base }) : '';
}

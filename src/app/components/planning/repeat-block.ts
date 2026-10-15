import { t, tk } from '../../i18n/i18n.ts';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { generateStepKey } from './workout-step-utils.ts';

// Repeat blocks in the workout builder. A new block starts as a real interval session,
// 6 × (800 m run + 400 m recovery), and the count, the work distance and the recovery are
// edited inline on the block, so a coach changes three numbers instead of building the block
// child by child. Pure (no React) so the defaults and the inline edits are unit-tested.

export const DEFAULT_REPEAT_COUNT = 6;
export const DEFAULT_WORK_METERS = 800;
export const DEFAULT_RECOVERY_METERS = 400;
/** The editor's repeat count floor (same rule as the full "Repeat count" field). */
export const MIN_REPEAT_COUNT = 2;

type KeyFactory = (stepType: string) => string;

function distanceStep(stepType: string, meters: number, makeKey: KeyFactory): WorkoutStep {
  return {
    stepKey: makeKey(stepType),
    stepType,
    advancementType: 'automatic',
    durationKind: 'distance',
    durationValue: meters,
    durationUnit: 'meters',
    plannedNotes: '',
    repeatCount: null,
    children: [],
  };
}

/** 6 × (800 m run + 400 m recovery). The repeat's own duration fields match the editor's step defaults. */
export function createDefaultRepeatBlock(makeKey: KeyFactory = generateStepKey): WorkoutStep {
  return {
    stepKey: makeKey('repeat'),
    stepType: 'repeat',
    advancementType: 'automatic',
    durationKind: 'time',
    durationValue: 60,
    durationUnit: 'seconds',
    plannedNotes: '',
    repeatCount: DEFAULT_REPEAT_COUNT,
    children: [
      distanceStep('run', DEFAULT_WORK_METERS, makeKey),
      distanceStep('recover', DEFAULT_RECOVERY_METERS, makeKey),
    ],
  };
}

const UNIT_LABELS: Record<string, string> = {
  meters: tk('m'),
  km: tk('km'),
  seconds: tk('s'),
  minutes: tk('min'),
};

const CHILD_TYPE_WORDS: Record<string, string> = {
  run: tk('run'),
  recover: tk('recovery'),
  rest: tk('rest'),
  warmup: tk('warm-up'),
  cooldown: tk('cool-down'),
};

export type RepeatQuickField = {
  childIndex: number;
  /** null while the field is empty. */
  value: number | null;
  /** Short unit for the inline field: m, km, s, min. */
  unitLabel: string;
  /** "run", "recovery", ... */
  typeWord: string;
  /** Lap-button steps have no value to edit. */
  editable: boolean;
};

export type RepeatQuickFields = {
  count: number | null;
  /** First child: the work part. */
  work: RepeatQuickField | null;
  /** Second child: the recovery part. */
  recovery: RepeatQuickField | null;
  /** Children after the second one (edited in the full step editor below). */
  extraChildren: number;
};

function quickField(step: WorkoutStep | undefined, childIndex: number): RepeatQuickField | null {
  if (!step) return null;
  const editable = step.advancementType !== 'lap_button_press';
  return {
    childIndex,
    value: editable && typeof step.durationValue === 'number' && Number.isFinite(step.durationValue) ? step.durationValue : null,
    unitLabel: editable ? (UNIT_LABELS[step.durationUnit] ? t(UNIT_LABELS[step.durationUnit]) : step.durationUnit) : '',
    typeWord: CHILD_TYPE_WORDS[step.stepType] ? t(CHILD_TYPE_WORDS[step.stepType]) : step.stepType,
    editable,
  };
}

/** The inline "count × (work + recovery)" fields of a repeat block. */
export function readRepeatQuickFields(step: WorkoutStep): RepeatQuickFields {
  const children = step.children ?? [];
  return {
    count: typeof step.repeatCount === 'number' && Number.isFinite(step.repeatCount) ? step.repeatCount : null,
    work: quickField(children[0], 0),
    recovery: quickField(children[1], 1),
    extraChildren: Math.max(0, children.length - 2),
  };
}

/** Raw count while typing (null when the field is empty); normalizeRepeatCount runs on blur. */
export function setRepeatCount(step: WorkoutStep, value: number | null): WorkoutStep {
  return { ...step, repeatCount: value };
}

export function normalizeRepeatCount(value: number | null): number {
  if (value == null || !Number.isFinite(value) || value < MIN_REPEAT_COUNT) return MIN_REPEAT_COUNT;
  return Math.floor(value);
}

/** New duration value for one child, in that child's current unit. */
export function setRepeatChildDuration(step: WorkoutStep, childIndex: number, value: number | null): WorkoutStep {
  const children = step.children ?? [];
  if (!children[childIndex]) return step;
  return {
    ...step,
    children: children.map((child, index) => (index === childIndex ? { ...child, durationValue: value } : child)),
  };
}

function describeChild(field: RepeatQuickField | null): string {
  if (!field) return '';
  if (!field.editable) return t('{type} to lap press', { type: field.typeWord });
  if (field.value == null) return field.typeWord;
  return t('{value} {unit} {type}', { value: field.value, unit: field.unitLabel, type: field.typeWord }).trim();
}

/** "6 × (800 m run + 400 m recovery)", "+ 1 more" for longer blocks, "6 × (no steps)" when empty. */
export function describeRepeatBlock(step: WorkoutStep): string {
  const fields = readRepeatQuickFields(step);
  const count = fields.count ?? MIN_REPEAT_COUNT;
  const parts = [describeChild(fields.work), describeChild(fields.recovery)].filter(Boolean);
  if (fields.extraChildren > 0) parts.push(t('{count} more', { count: fields.extraChildren }));
  return t('{count} × ({parts})', { count, parts: parts.length > 0 ? parts.join(' + ') : t('no steps') });
}

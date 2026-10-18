// The coach's own setup of the workout types in the Library: the 4-letter code prefix of each type and
// which types are shown in the pickers and filter chips. Kept in this browser (the API has no place for it
// yet), applied to the code generator once per page. Pure helpers plus a thin storage layer, no React.

import {
  DEFAULT_WORKOUT_TYPE_PREFIX,
  LEGACY_TYPE_PREFIXES,
  WORKOUT_TYPE_VALUES,
  isWorkoutType,
  resolveCodeType,
  setWorkoutTypePrefixOverrides,
  workoutTypePrefix,
  type WorkoutTypeValue,
} from './workout-code.ts';
import type { WorkoutStep } from '../../api/planning-contracts.ts';

export const WORKOUT_TYPE_SETTINGS_KEY = 'rc.library.type-settings.v1';

export type WorkoutTypeSettings = {
  /** Only the prefixes that differ from the built-in one. */
  prefixes: Partial<Record<WorkoutTypeValue, string>>;
  /** Types the coach removed from the pickers and chips. Workouts of that type stay in the library. */
  hidden: WorkoutTypeValue[];
};

export const EMPTY_TYPE_SETTINGS: WorkoutTypeSettings = { prefixes: {}, hidden: [] };

/** 2-4 Latin letters or digits, upper case; '' when nothing usable is left. */
export function normalizePrefix(input: string): string {
  return (input ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
}

export type PrefixProblem = 'too_short' | 'duplicate';

export function effectivePrefix(type: WorkoutTypeValue, settings: WorkoutTypeSettings): string {
  return settings.prefixes[type] || DEFAULT_WORKOUT_TYPE_PREFIX[type];
}

/** Why `input` cannot be the prefix of `type`, or null when it can. A prefix identifies one type. */
export function prefixProblem(type: WorkoutTypeValue, input: string, settings: WorkoutTypeSettings): PrefixProblem | null {
  const prefix = normalizePrefix(input);
  if (prefix.length < 2) return 'too_short';
  for (const other of WORKOUT_TYPE_VALUES) {
    if (other !== type && effectivePrefix(other, settings) === prefix) return 'duplicate';
  }
  return null;
}

/** Set (or, with the built-in value or an empty one, reset) the prefix of a type. Returns the settings unchanged on a bad prefix. */
export function withPrefix(settings: WorkoutTypeSettings, type: WorkoutTypeValue, input: string): WorkoutTypeSettings {
  const prefix = normalizePrefix(input);
  const prefixes = { ...settings.prefixes };
  if (prefix === '' || prefix === DEFAULT_WORKOUT_TYPE_PREFIX[type]) {
    delete prefixes[type];
  } else {
    if (prefixProblem(type, prefix, settings)) return settings;
    prefixes[type] = prefix;
  }
  return { ...settings, prefixes };
}

export function withTypeHidden(settings: WorkoutTypeSettings, type: WorkoutTypeValue, hidden: boolean): WorkoutTypeSettings {
  const rest = settings.hidden.filter((item) => item !== type);
  return { ...settings, hidden: hidden ? [...rest, type] : rest };
}

/** The types shown in pickers and chips; `keep` (e.g. the type of the workout being edited) is always included. */
export function visibleWorkoutTypes(settings: WorkoutTypeSettings, keep?: string | null): WorkoutTypeValue[] {
  return WORKOUT_TYPE_VALUES.filter((type) => !settings.hidden.includes(type) || type === keep);
}

export function parseTypeSettings(raw: string | null | undefined): WorkoutTypeSettings {
  try {
    const parsed: unknown = JSON.parse(raw ?? '');
    if (!parsed || typeof parsed !== 'object') return EMPTY_TYPE_SETTINGS;
    const source = parsed as { prefixes?: unknown; hidden?: unknown };
    const prefixes: Partial<Record<WorkoutTypeValue, string>> = {};
    if (source.prefixes && typeof source.prefixes === 'object') {
      for (const [type, value] of Object.entries(source.prefixes as Record<string, unknown>)) {
        const prefix = typeof value === 'string' ? normalizePrefix(value) : '';
        if (isWorkoutType(type) && prefix.length >= 2) prefixes[type] = prefix;
      }
    }
    const hidden = Array.isArray(source.hidden) ? source.hidden.filter((item): item is WorkoutTypeValue => isWorkoutType(item)) : [];
    return { prefixes, hidden };
  } catch {
    return EMPTY_TYPE_SETTINGS;
  }
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function browserStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadTypeSettings(store: StorageLike | null = browserStorage()): WorkoutTypeSettings {
  try {
    return parseTypeSettings(store?.getItem(WORKOUT_TYPE_SETTINGS_KEY));
  } catch {
    return EMPTY_TYPE_SETTINGS;
  }
}

/** Saves the settings and makes the code generator use them. */
export function saveTypeSettings(settings: WorkoutTypeSettings, store: StorageLike | null = browserStorage()): void {
  setWorkoutTypePrefixOverrides(settings.prefixes);
  try {
    store?.setItem(WORKOUT_TYPE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Blocked storage: the change lasts until the page closes.
  }
}

/** Reads the stored settings into the code generator; call when a screen that shows or builds codes mounts. */
export function applyStoredTypeSettings(): WorkoutTypeSettings {
  const settings = loadTypeSettings();
  setWorkoutTypePrefixOverrides(settings.prefixes);
  return settings;
}

type TypedTemplate = { code?: string | null; workoutType?: string | null; name: string; steps?: ReadonlyArray<WorkoutStep> | null };

/**
 * The type a library workout belongs to for the type chips: the prefix of its code (current or built-in),
 * else its stored type, else the type its name or structure suggests. Folders do not matter.
 */
export function templateWorkoutType(template: TypedTemplate): WorkoutTypeValue {
  const head = (template.code ?? '').split('·')[0].trim().toUpperCase();
  if (head) {
    const byPrefix = WORKOUT_TYPE_VALUES.find(
      (type) => type !== 'other' && (workoutTypePrefix(type) === head || DEFAULT_WORKOUT_TYPE_PREFIX[type] === head),
    );
    if (byPrefix) return byPrefix;
    // Codes saved with the old 3-letter prefixes keep their type.
    const byLegacy = LEGACY_TYPE_PREFIXES[head];
    if (byLegacy) return byLegacy;
  }
  return resolveCodeType(template.workoutType, template.name, template.steps);
}

/** Count of workouts per type (only types that have some). */
export function countByType(templates: ReadonlyArray<TypedTemplate>): Partial<Record<WorkoutTypeValue, number>> {
  const counts: Partial<Record<WorkoutTypeValue, number>> = {};
  for (const template of templates) {
    const type = templateWorkoutType(template);
    counts[type] = (counts[type] ?? 0) + 1;
  }
  return counts;
}

/**
 * Settings from what the coach typed in the prefixes dialog (one text per type). Every type needs a usable,
 * unique prefix; a type with a problem is listed in `errors` and `settings` is null. Swapping two prefixes works
 * because the check is over the final set, not one change at a time.
 */
export function settingsFromDraft(
  draft: Readonly<Partial<Record<WorkoutTypeValue, string>>>,
  hidden: ReadonlyArray<WorkoutTypeValue>,
): { settings: WorkoutTypeSettings | null; errors: Partial<Record<WorkoutTypeValue, PrefixProblem>> } {
  const final = {} as Record<WorkoutTypeValue, string>;
  for (const type of WORKOUT_TYPE_VALUES) final[type] = normalizePrefix(draft[type] ?? '') || DEFAULT_WORKOUT_TYPE_PREFIX[type];
  const errors: Partial<Record<WorkoutTypeValue, PrefixProblem>> = {};
  for (const type of WORKOUT_TYPE_VALUES) {
    if (final[type].length < 2) errors[type] = 'too_short';
    else if (WORKOUT_TYPE_VALUES.some((other) => other !== type && final[other] === final[type])) errors[type] = 'duplicate';
  }
  if (Object.keys(errors).length > 0) return { settings: null, errors };
  const prefixes: Partial<Record<WorkoutTypeValue, string>> = {};
  for (const type of WORKOUT_TYPE_VALUES) if (final[type] !== DEFAULT_WORKOUT_TYPE_PREFIX[type]) prefixes[type] = final[type];
  return { settings: { prefixes, hidden: [...hidden] }, errors };
}

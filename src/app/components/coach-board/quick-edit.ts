// E3: "+ / −" on a board workout: one more repeat (5×1500 → 6×1500), or a longer single main run,
// saved as an edit of this athlete's workout only. Pure helpers, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { MIN_REPEAT_COUNT } from '../planning/repeat-block.ts';

export const MAX_QUICK_REPEATS = 40;

/** What the buttons change: the first repeat block, or else the first plain main run measured in distance or time. */
export type QuickEdit =
  | { kind: 'repeat'; index: number; value: number }
  | { kind: 'length'; index: number; value: number; unit: string };

const LENGTH_STEPS: Record<string, number> = { km: 1, meters: 100, minutes: 5 };
const MAIN_TYPES = new Set(['run', 'active', 'interval']);

export function findQuickEdit(steps: ReadonlyArray<WorkoutStep>): QuickEdit | null {
  const repeatIndex = steps.findIndex((step) => step.stepType === 'repeat' && typeof step.repeatCount === 'number' && step.repeatCount >= MIN_REPEAT_COUNT);
  if (repeatIndex >= 0) return { kind: 'repeat', index: repeatIndex, value: steps[repeatIndex].repeatCount as number };
  const runIndex = steps.findIndex((step) => MAIN_TYPES.has(step.stepType)
    && step.advancementType !== 'lap_button_press'
    && LENGTH_STEPS[step.durationUnit] != null
    && typeof step.durationValue === 'number' && step.durationValue > 0);
  if (runIndex < 0) return null;
  const run = steps[runIndex];
  return { kind: 'length', index: runIndex, value: run.durationValue as number, unit: run.durationUnit };
}

export function nextQuickValue(edit: QuickEdit, direction: 1 | -1): number | null {
  if (edit.kind === 'repeat') {
    const value = edit.value + direction;
    return value >= MIN_REPEAT_COUNT && value <= MAX_QUICK_REPEATS ? value : null;
  }
  const step = LENGTH_STEPS[edit.unit];
  // Off-grid values (2.5 km) snap to the grid first: 2.5 → 3 or 2.
  const value = direction > 0 ? Math.floor(edit.value / step + 1e-9) * step + step : Math.ceil(edit.value / step - 1e-9) * step - step;
  const rounded = Math.round(value * 1000) / 1000;
  return rounded >= step ? rounded : null;
}

export function canQuickStep(edit: QuickEdit, direction: 1 | -1): boolean {
  return nextQuickValue(edit, direction) != null;
}

/** The steps after one press, or null when the press would go out of range. */
export function applyQuickEdit<T extends WorkoutStep>(steps: ReadonlyArray<T>, edit: QuickEdit, direction: 1 | -1): T[] | null {
  const value = nextQuickValue(edit, direction);
  if (value == null) return null;
  return steps.map((step, index) => {
    if (index !== edit.index) return step;
    return edit.kind === 'repeat' ? { ...step, repeatCount: value } : { ...step, durationValue: value };
  });
}

const UNIT_WORDS: Record<string, string> = { km: 'km', meters: 'm', minutes: 'min' };

/** "6 ×", "8 km", "45 min": the value between the buttons. */
export function describeQuickEdit(edit: QuickEdit): string {
  if (edit.kind === 'repeat') return t('{count} repeats', { count: edit.value });
  return `${edit.value} ${t(UNIT_WORDS[edit.unit] ?? edit.unit)}`;
}

function escapeNumber(value: number): string {
  return String(value).replace('.', '\\.');
}

/** Keeps a name or code that spells the old count in step: "5×1500" → "6×1500", "10 km" → "11 km". */
export function renameForQuickEdit(text: string, edit: QuickEdit, next: number): string {
  if (!text) return text;
  const old = escapeNumber(edit.value);
  const pattern = edit.kind === 'repeat'
    ? new RegExp(`(^|[^\\d.])${old}(\\s*[×xX*])`)
    : new RegExp(`(^|[^\\d.])${old}(\\s*(?:km|K|ק"מ|m|מ'|min|דק'|s))`);
  return text.replace(pattern, `$1${next}$2`);
}

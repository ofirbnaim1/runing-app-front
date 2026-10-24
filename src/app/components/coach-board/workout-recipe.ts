import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { ltr, t, tk } from '../../i18n/i18n.ts';
import { classifyStepIntensity, VDOT_ZONE_BY_TARGET, type StepIntensity } from '../planning/builder-structure.ts';
import { compactExtent, isStrideRepetition } from '../planning/structure-motif.ts';
import { formatVdotAdjustment, formatVdotTargetLabel, parseVdotTarget, vdotIntensityPercent } from '../planning/vdot-targets.ts';
import { formatCoachTargetDisplay } from '../planning/workout-step-utils.ts';

// Board studio, stage 1: how a Library workout is built, without any athlete's paces. The card in the
// board Library shows it as a table (part · segment · repeats · VDOT target · intensity), and every
// row shows it as one recipe line ("Warm-up 2 km · 5×1.50 km @T · Recovery 90″ · Cool-down 2 km").

export type RecipePart = 'warmup' | 'main' | 'strides' | 'run' | 'recovery' | 'cooldown';

export const RECIPE_PART_LABELS: Readonly<Record<RecipePart, string>> = {
  warmup: tk('Warm-up'),
  main: tk('Main part'),
  strides: tk('Strides'),
  run: tk('Run'),
  recovery: tk('Rest'),
  cooldown: tk('Cool-down'),
};

export type RecipeRow = {
  key: string;
  part: RecipePart;
  /** "1.50 km", "90″", "10′"; '' for a step that ends on the lap button. */
  segment: string;
  /** 1 outside a repeat. */
  repeats: number;
  /** "T · Threshold", "M · Marathon +10s"; a coach's own target as typed; '' when none. */
  target: string;
  /** "92%" of VDOT for a VDOT target; '' otherwise. */
  intensityPercent: string;
  intensity: StepIntensity;
  /** A hard run: the block the workout is about (highlighted amber, like the structure glyph). */
  main: boolean;
  /** The step itself, for the fit lens's per-athlete numbers. */
  step: WorkoutStep;
};

function stepKind(step: WorkoutStep): string {
  return (step.stepType || '').trim().toLowerCase();
}

function repeatCount(step: WorkoutStep): number {
  return Math.max(1, Math.round(Number(step.repeatCount) || 1));
}

function targetOf(step: WorkoutStep): { target: string; intensityPercent: string } {
  const notes = (step.plannedNotes ?? '').trim();
  const vdot = parseVdotTarget(notes);
  if (vdot) {
    const entry = VDOT_ZONE_BY_TARGET[vdot.target];
    return { target: `${ltr(entry.code)} · ${formatVdotTargetLabel(notes)}`, intensityPercent: ltr(`${vdotIntensityPercent(vdot)}%`) };
  }
  return { target: notes ? formatCoachTargetDisplay(notes) : '', intensityPercent: '' };
}

/** Strides (a set of runs of 100 m or less) are never the main part, whatever their pace. */
function partOf(step: WorkoutStep, intensity: StepIntensity, strides = false): RecipePart {
  const kind = stepKind(step);
  if (kind === 'warmup') return 'warmup';
  if (kind === 'cooldown') return 'cooldown';
  if (kind !== 'run') return 'recovery';
  if (strides) return 'strides';
  return intensity === 'hard' ? 'main' : 'run';
}

function rowOf(step: WorkoutStep, repeats: number, key: string, strides: boolean): RecipeRow {
  const intensity = classifyStepIntensity(step);
  const part = partOf(step, intensity, strides);
  return { key, part, segment: compactExtent(step), repeats, ...targetOf(step), intensity, main: part === 'main', step };
}

/** One row per step; a repeat's steps carry its count. A nested repeat multiplies the counts. */
export function recipeRows(steps: ReadonlyArray<WorkoutStep> | null | undefined): RecipeRow[] {
  const rows: RecipeRow[] = [];
  const walk = (list: ReadonlyArray<WorkoutStep>, multiplier: number, prefix: string, strides: boolean) => {
    list.forEach((step, index) => {
      const key = `${prefix}${step.stepKey || index}`;
      if (stepKind(step) === 'repeat') {
        const children = step.children ?? [];
        walk(children, multiplier * repeatCount(step), `${key}/`, strides || isStrideRepetition(children as never));
      } else rows.push(rowOf(step, multiplier, key, strides));
    });
  };
  walk(steps ?? [], 1, '', false);
  return rows;
}

/** "@T", "@M +10s", "@10K 95%": the pace a hard step is run at, for the recipe line. */
function anchorText(step: WorkoutStep): string {
  const notes = (step.plannedNotes ?? '').trim();
  const vdot = parseVdotTarget(notes);
  if (!vdot) return '';
  const adjustment = formatVdotAdjustment(vdot);
  return `@${ltr(VDOT_ZONE_BY_TARGET[vdot.target].code)}${adjustment ? ` ${adjustment}` : ''}`;
}

function stepPhrase(step: WorkoutStep): string {
  const intensity = classifyStepIntensity(step);
  const part = partOf(step, intensity);
  const extent = compactExtent(step);
  if (part === 'main') return [extent, anchorText(step)].filter(Boolean).join(' ');
  if (part === 'run') return [extent, t('easy')].filter(Boolean).join(' ');
  return [t(RECIPE_PART_LABELS[part]), extent].filter(Boolean).join(' ');
}

/** The workout in one line: "Warm-up 2 km · 5×(1.50 km @T · Recovery 90″) · Cool-down 2 km". */
export function recipeLine(steps: ReadonlyArray<WorkoutStep> | null | undefined): string {
  const phrase = (step: WorkoutStep): string => {
    if (stepKind(step) !== 'repeat') return stepPhrase(step);
    const inner = (step.children ?? []).map(phrase).filter(Boolean);
    if (inner.length === 0) return '';
    const body = inner.length === 1 ? inner[0] : `(${inner.join(' · ')})`;
    return `${ltr(`${repeatCount(step)}×`)}${body}`;
  };
  return (steps ?? []).map(phrase).filter(Boolean).join(' · ');
}

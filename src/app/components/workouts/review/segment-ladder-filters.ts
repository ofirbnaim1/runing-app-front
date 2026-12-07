// Segments card filter (owner 2026-11-02): the step types as Garmin lists them (warm-up, run, recovery, rest,
// cool-down), one chip per type the workout has, offered only when there is more than one. A float run at a feel
// ("1m Medium") is named by that feel, not "Recovery": it is run to a pace.
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import { t } from '../../../i18n/i18n.ts';

/** 'warmup' | 'run' | 'float-Medium' | 'float-Fast' | 'recover' | 'rest' | 'cooldown'. */
export type SegmentType = string;

/** A chip: its type, its label and how many rows it keeps. */
export type FilterChip = { key: SegmentType; label: string; count: number };

// Strides have a chip of their own (owner 2026-11-30: "a filter for every segment type"), after the warm-up they end.
const TYPE_ORDER: ReadonlyArray<SegmentType> = ['warmup', 'strides', 'run', 'float-Fast', 'float-Medium', 'recover', 'rest', 'cooldown'];
const TYPE_LABELS: Readonly<Record<SegmentType, string>> = {
  warmup: 'Warm-up', strides: 'Strides', run: 'Run', 'float-Fast': 'Fast', 'float-Medium': 'Medium', recover: 'Recovery', rest: 'Rest', cooldown: 'Cool-down',
};

/** A step's type: work is a run, a float is its feel, other recoveries are a rest only when the plan stands still. */
export function segmentTypeOf(block: Pick<StepBlock, 'kind' | 'restKind' | 'floatFeel'>): SegmentType {
  switch (block.kind) {
    case 'warmup': return 'warmup';
    case 'cooldown': return 'cooldown';
    case 'recovery':
      if (block.floatFeel) return `float-${block.floatFeel}`;
      return block.restKind === 'rest' ? 'rest' : 'recover';
    default: return 'run';
  }
}

const FEELS = new Set(['Medium', 'Fast']);

/** A float's name: its feel in words ("Medium"), or its pace as the code writes it ("@M", "@3:50"). */
export function floatName(feel: string): string {
  return FEELS.has(feel) ? t(feel) : `@${feel}`;
}

/**
 * A run segment's name: "Easy" when the coach set it at E or easy (owner 2026-12-07: `6×(1m@fast+1m@E)` showed the
 * easy minute as "Run"), else "Run".
 */
export function segmentName(block: Pick<StepBlock, 'targetLabel'>): string {
  const label = block.targetLabel ?? '';
  return label === 'easy' || /^E(?![A-Za-z])/.test(label) ? t('Easy') : t('Run');
}

/** True for the types that list the rests after the segments rather than the segments. */
export function isRestType(type: SegmentType | null): boolean {
  return type != null && (type === 'recover' || type === 'rest' || type.startsWith('float-'));
}

/** Type chips in Garmin's order, each with its count; none when the workout has a single type. Strides are counted apart. */
export function typeChips(blocks: ReadonlyArray<Pick<StepBlock, 'kind' | 'restKind' | 'floatFeel'>>, stridesCount = 0): FilterChip[] {
  const types = [...blocks.map(segmentTypeOf), ...Array.from({ length: stridesCount }, () => 'strides')];
  // A float at a pace ("float-M") has its own chip, after the feels and before the recoveries.
  const paced = [...new Set(types.filter((type) => type.startsWith('float-') && !TYPE_ORDER.includes(type)))];
  const order = [...TYPE_ORDER.slice(0, 5), ...paced, ...TYPE_ORDER.slice(5)];
  const chips = order
    .map((key) => ({ key, label: TYPE_LABELS[key] ? t(TYPE_LABELS[key]) : floatName(key.slice('float-'.length)), count: types.filter((type) => type === key).length }))
    .filter((chip) => chip.count > 0);
  return chips.length > 1 ? chips : [];
}

const EFFORT_LABELS: Readonly<Record<string, string>> = { fast: 'Fast', medium: 'Medium', easy: 'Easy', FEEL: 'by feel', MAX: 'Max' };

/** The effort word a segment is run at ("Fast", "Medium"), shown beside its length; null for anchors and paces. */
export function effortWord(block: Pick<StepBlock, 'targetLabel'>): string | null {
  const label = block.targetLabel;
  return label && EFFORT_LABELS[label] ? t(EFFORT_LABELS[label]) : null;
}

/**
 * A step run by feel has no target to be judged on (owner 2026-11-30: 30 s "Fast" hills were shown against 6:30), so
 * its row names the feel where the target bar stands ("Fast", "Medium", "Easy") and it never counts in target.
 * Null when the step has a target, or no feel.
 */
export function feelInPlaceOfTarget(block: Pick<StepBlock, 'targetUnit' | 'targetLabel' | 'floatFeel'>): string | null {
  if (block.targetUnit != null) return null;
  if (block.floatFeel) return FEELS.has(block.floatFeel) ? t(block.floatFeel) : null;
  return effortWord(block);
}

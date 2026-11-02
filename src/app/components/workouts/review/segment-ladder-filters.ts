// Segments card filter (owner 2026-11-02): the step types as Garmin lists them (warm-up, run, recovery, rest,
// cool-down), one chip per type the workout has, offered only when there is more than one. A float run at a feel
// ("1m Medium") is named by that feel, not "Recovery": it is run to a pace.
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import { t } from '../../../i18n/i18n.ts';

/** 'warmup' | 'run' | 'float-Medium' | 'float-Fast' | 'recover' | 'rest' | 'cooldown'. */
export type SegmentType = string;

/** A chip: its type, its label and how many rows it keeps. */
export type FilterChip = { key: SegmentType; label: string; count: number };

const TYPE_ORDER: ReadonlyArray<SegmentType> = ['warmup', 'run', 'float-Fast', 'float-Medium', 'recover', 'rest', 'cooldown'];
const TYPE_LABELS: Readonly<Record<SegmentType, string>> = {
  warmup: 'Warm-up', run: 'Run', 'float-Fast': 'Fast', 'float-Medium': 'Medium', recover: 'Recovery', rest: 'Rest', cooldown: 'Cool-down',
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

/** True for the types that list the rests after the segments rather than the segments. */
export function isRestType(type: SegmentType | null): boolean {
  return type != null && (type === 'recover' || type === 'rest' || type.startsWith('float-'));
}

/** Type chips in Garmin's order, each with its count; none when the workout has a single type. */
export function typeChips(blocks: ReadonlyArray<Pick<StepBlock, 'kind' | 'restKind' | 'floatFeel'>>): FilterChip[] {
  const chips = TYPE_ORDER
    .map((key) => ({ key, label: t(TYPE_LABELS[key]), count: blocks.filter((block) => segmentTypeOf(block) === key).length }))
    .filter((chip) => chip.count > 0);
  return chips.length > 1 ? chips : [];
}

const EFFORT_LABELS: Readonly<Record<string, string>> = { fast: 'Fast', medium: 'Medium', easy: 'Easy', FEEL: 'by feel', MAX: 'Max' };

/** The effort word a segment is run at ("Fast", "Medium"), shown beside its length; null for anchors and paces. */
export function effortWord(block: Pick<StepBlock, 'targetLabel'>): string | null {
  const label = block.targetLabel;
  return label && EFFORT_LABELS[label] ? t(EFFORT_LABELS[label]) : null;
}

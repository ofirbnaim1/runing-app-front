import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import { t } from '../../../i18n/i18n.ts';

export type SegmentFilter = 'all' | 'work' | 'recovery' | 'ends';

const ORDER: ReadonlyArray<Exclude<SegmentFilter, 'all'>> = ['work', 'recovery', 'ends'];

export function segmentFilterOf(block: Pick<StepBlock, 'kind'>): Exclude<SegmentFilter, 'all'> {
  return block.kind === 'warmup' || block.kind === 'cooldown' ? 'ends' : block.kind;
}

export function matchesSegmentFilter(block: Pick<StepBlock, 'kind'>, filter: SegmentFilter): boolean {
  return filter === 'all' || segmentFilterOf(block) === filter;
}

/** The filters worth offering: "all" plus each kind the workout has; none when it has a single kind. */
export function availableSegmentFilters(blocks: ReadonlyArray<Pick<StepBlock, 'kind'>>): SegmentFilter[] {
  const present = ORDER.filter((filter) => blocks.some((block) => segmentFilterOf(block) === filter));
  return present.length > 1 ? ['all', ...present] : [];
}

export function segmentFilterLabel(filter: SegmentFilter): string {
  switch (filter) {
    case 'work': return t('Work');
    case 'recovery': return t('Rests');
    case 'ends': return t('Warm-up and cool-down');
    default: return t('All');
  }
}

/** "12 work segments" / "11 rests" / "2 warm-up and cool-down segments" / "36 segments". */
export function segmentCountLabel(filter: SegmentFilter, count: number): string {
  switch (filter) {
    case 'work': return t('{count} work segments', { count });
    case 'recovery': return t('{count} rests', { count });
    case 'ends': return t('{count} warm-up and cool-down segments', { count });
    default: return t('{count} segments', { count });
  }
}

/**
 * A heading before the first shown segment of each repetition: "Set 2 · rep 3 of 4", or "Rep 3 of 4" when the
 * workout has one set. Keyed by stepIndex; a repetition hidden by the filter gets no heading.
 */
export function setHeadings(all: ReadonlyArray<Pick<StepBlock, 'stepIndex' | 'repeat'>>, shown: ReadonlyArray<Pick<StepBlock, 'stepIndex' | 'repeat'>>): Map<number, string> {
  const sets: number[] = [];
  for (const block of all) {
    if (block.repeat && !sets.includes(block.repeat.parentStepIndex)) sets.push(block.repeat.parentStepIndex);
  }
  const headings = new Map<number, string>();
  let previous: string | null = null;
  for (const block of shown) {
    const repeat = block.repeat;
    const key = repeat ? `${repeat.parentStepIndex}:${repeat.iteration}` : null;
    if (repeat && key !== previous) {
      const rep = { rep: repeat.iteration, count: repeat.count };
      headings.set(block.stepIndex, sets.length > 1
        ? t('Set {set} · rep {rep} of {count}', { set: sets.indexOf(repeat.parentStepIndex) + 1, ...rep })
        : t('Rep {rep} of {count}', rep));
    }
    previous = key;
  }
  return headings;
}

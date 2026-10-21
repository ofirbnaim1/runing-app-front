import { t } from '../../i18n/i18n.ts';
import { formatDistance } from './workout-step-utils.ts';
import { formatStepTypeTitle } from './step-labels.ts';
import type { StructureSegment } from './builder-structure.ts';

// How the structure chart draws a workout: a repeat set of MOTIF_MIN_REPEATS or more becomes one capsule that
// shows a single repetition at full size with "×N" (the motif), so a 10 × 4-step fartlek reads as four blocks,
// not a comb of forty. Under the chart, a chapter ruler gives every chapter its name and length (three fixed floors:
// pace above the chart, nothing inside a block, name + length below).

/** Repeat sets with at least this many repetitions fold into one motif. */
export const MOTIF_MIN_REPEATS = 3;

/** Inside a motif the fastest step is full height and the slowest this share of it. */
const MOTIF_MIN_HEIGHT_PERCENT = 45;

export type MotifStep = {
  segment: StructureSegment;
  /** Height by pace relative to the set (faster = taller); undefined keeps the intensity's own height. */
  heightPercent?: number;
};

export type StructureItem =
  | { kind: 'step'; key: string; weight: number; segment: StructureSegment }
  | { kind: 'motif'; key: string; weight: number; repeats: number; steps: MotifStep[] };

export type StructureChapter = {
  key: string;
  /** Same scale as the items' weights, so the ruler lines up with the chart. */
  weight: number;
  /** "Warmup", "Run", "10 × (2′ + 1′ + 1′ + 1′)". */
  label: string;
  /** The second line: "20′", "2.00 km", or a set's recovery ("Recover 90″"); '' when there is nothing to add. */
  detail: string;
  main: boolean;
};

function sumWeights(segments: StructureSegment[]) {
  return segments.reduce((total, segment) => total + segment.weight, 0);
}

function motifHeights(repetition: StructureSegment[]): MotifStep[] {
  const paced = repetition.filter((segment) => segment.intensity !== 'recovery' && segment.paceSecondsPerKm);
  const paces = paced.map((segment) => segment.paceSecondsPerKm as number);
  const fastest = Math.min(...paces);
  const slowest = Math.max(...paces);
  if (paced.length < 2 || slowest <= fastest) return repetition.map((segment) => ({ segment }));
  return repetition.map((segment) => {
    if (!paced.includes(segment)) return { segment };
    const share = (slowest - (segment.paceSecondsPerKm as number)) / (slowest - fastest);
    return { segment, heightPercent: Math.round(MOTIF_MIN_HEIGHT_PERCENT + (100 - MOTIF_MIN_HEIGHT_PERCENT) * share) };
  });
}

/** The blocks of one repeat group starting at `start` (consecutive segments with the same group key). */
function groupAt(segments: StructureSegment[], start: number): StructureSegment[] {
  const key = segments[start].groupKey;
  let end = start;
  while (end < segments.length && segments[end].groupKey === key) end += 1;
  return segments.slice(start, end);
}

/** Steps stay single blocks; a set of MOTIF_MIN_REPEATS or more becomes a motif weighted by the whole set. */
export function layoutStructure(segments: StructureSegment[]): StructureItem[] {
  const items: StructureItem[] = [];
  let index = 0;
  while (index < segments.length) {
    const segment = segments[index];
    if (segment.groupKey && segment.repeat && segment.repeat.total >= MOTIF_MIN_REPEATS) {
      const group = groupAt(segments, index);
      const repetition = group.filter((member) => member.repeat?.index === 1).map((member) => ({ ...member, folded: true }));
      items.push({
        kind: 'motif',
        key: segment.groupKey,
        weight: sumWeights(repetition) * segment.repeat.total,
        repeats: segment.repeat.total,
        steps: motifHeights(repetition),
      });
      index += group.length;
      continue;
    }
    items.push({ kind: 'step', key: segment.key, weight: segment.weight, segment });
    index += 1;
  }
  return items;
}

/** "2′", "45″", "1:30", "400 m", "1.50 km"; '' for a lap-button or open step. */
export function compactExtent(segment: StructureSegment): string {
  if (segment.advancementType === 'lap_button_press') return '';
  const value = Number(segment.durationValue);
  if (!Number.isFinite(value) || value <= 0) return '';
  switch (segment.durationUnit) {
    case 'minutes':
    case 'seconds': {
      const seconds = Math.round(segment.durationUnit === 'minutes' ? value * 60 : value);
      if (seconds % 60 === 0) return `${seconds / 60}′`;
      if (seconds < 60) return `${seconds}″`;
      return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    }
    case 'meters':
      return value < 1000 ? t('{value} m', { value }) : formatDistance(value);
    case 'km':
      return formatDistance(value * 1000);
    default:
      return '';
  }
}

/** "10 × (2′ + 1′ + 1′ + 1′)", "6 × 400 m"; falls back to the step names when the steps have no length. */
export function describeSet(repetition: StructureSegment[], repeats: number): string {
  const parts = repetition.map((segment) => compactExtent(segment) || formatStepTypeTitle(segment.stepType));
  const body = parts.length === 1 ? parts[0] : `(${parts.join(' + ')})`;
  return `${repeats} × ${body}`;
}

type Chapter = { key: string; segments: StructureSegment[]; weight: number; groupWeight: number };

const SIDE_TYPES = new Set(['warmup', 'cooldown', 'recover', 'recovery', 'rest']);

/** A set's line pair: the running steps as the formula, the recovery under it ("5 × 1.50 km" / "Recover 90″"). */
function describeSetChapter(repetition: StructureSegment[], repeats: number): { label: string; detail: string } {
  const running = repetition.filter((segment) => segment.intensity !== 'recovery');
  const recovery = repetition.filter((segment) => segment.intensity === 'recovery');
  if (running.length === 0 || recovery.length === 0) return { label: describeSet(repetition, repeats), detail: '' };
  const detail = recovery
    .map((segment) => [formatStepTypeTitle(segment.stepType), compactExtent(segment)].filter(Boolean).join(' '))
    .join(' + ');
  return { label: describeSet(running, repeats), detail };
}

/**
 * One chapter per step outside a set and one per set. The main chapter is the set of the longest total time, or,
 * without a set, the longest running step (the 16 km of a long run). Every chapter gets a name and a length.
 */
export function buildStructureChapters(segments: StructureSegment[]): StructureChapter[] {
  const chapters: Chapter[] = [];
  let index = 0;
  while (index < segments.length) {
    const segment = segments[index];
    if (segment.groupKey && segment.repeat) {
      const group = groupAt(segments, index);
      const repetitionWeight = sumWeights(group.filter((member) => member.repeat?.index === 1));
      const groupWeight = repetitionWeight * segment.repeat.total;
      // A folded set is drawn at its full length; an unfolded one is drawn block by block.
      const drawnWeight = segment.repeat.total >= MOTIF_MIN_REPEATS ? groupWeight : sumWeights(group);
      chapters.push({ key: segment.groupKey, segments: group, weight: drawnWeight, groupWeight });
      index += group.length;
      continue;
    }
    chapters.push({ key: segment.key, segments: [segment], weight: segment.weight, groupWeight: 0 });
    index += 1;
  }

  const longestSet = chapters.reduce<Chapter | null>((best, chapter) => (chapter.groupWeight > (best?.groupWeight ?? 0) ? chapter : best), null);
  const main = longestSet ?? chapters.reduce<Chapter | null>((best, chapter) => {
    const type = (chapter.segments[0].stepType || '').trim().toLowerCase();
    if (SIDE_TYPES.has(type) || chapter.segments[0].intensity === 'recovery') return best;
    return chapter.weight > (best?.weight ?? 0) ? chapter : best;
  }, null);

  return chapters.map((chapter) => {
    const first = chapter.segments[0];
    const text = first.groupKey && first.repeat
      ? describeSetChapter(chapter.segments.filter((member) => member.repeat?.index === 1), first.repeat.total)
      : { label: formatStepTypeTitle(first.stepType), detail: compactExtent(first) };
    return { key: chapter.key, weight: chapter.weight, ...text, main: chapter === main };
  });
}

/** "Warm." / "חימ׳": the first word cut to three letters, for a chapter too narrow for its name; formulas stay whole. */
export function abbreviateChapter(label: string): string {
  if (/\d/.test(label)) return label;
  const word = label.trim().split(/\s+/)[0] ?? '';
  if (word.length <= 4) return word;
  return word.slice(0, 3) + (/[\u0590-\u05FF]/.test(word) ? '׳' : '.');
}

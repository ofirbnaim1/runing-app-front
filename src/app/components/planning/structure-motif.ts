import { t } from '../../i18n/i18n.ts';
import { formatDistance } from './workout-step-utils.ts';
import { formatStepTypeTitle } from './step-labels.ts';
import type { StructureSegment } from './builder-structure.ts';

// How the structure chart draws a workout: a repeat set of MOTIF_MIN_REPEATS or more becomes one capsule that
// shows a single repetition at full size with "×N" (the motif), so a 10 × 4-step fartlek reads as four blocks,
// not a comb of forty. Under the chart, a chapter ruler names warm-up, cool-down and every set.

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
  /** "Warmup 20′", "10 × (2′ + 1′ + 1′ + 1′)"; '' for a chapter without a caption. */
  label: string;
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

/** A set run hard over 100 m or less is strides. */
export const STRIDE_MAX_METERS = 100;

type StrideStep = { stepType?: string | null; durationUnit?: string | null; durationValue?: number | string | null };

function stepMeters(step: StrideStep): number | null {
  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (step.durationUnit === 'meters') return value;
  if (step.durationUnit === 'km') return value * 1000;
  return null;
}

/** One repetition of a set whose every running step (not rest or recovery) is a distance of up to 100 m. */
export function isStrideRepetition(repetition: ReadonlyArray<StrideStep>): boolean {
  const running = repetition.filter((step) => !/^(recover|rest)/.test((step.stepType || '').trim().toLowerCase()));
  return running.length > 0 && running.every((step) => {
    const meters = stepMeters(step);
    return meters != null && meters <= STRIDE_MAX_METERS;
  });
}

/** "10 × (2′ + 1′ + 1′ + 1′)", "6 × 400 m", "3 × 100 m strides"; falls back to the step names when the steps have no length. */
export function describeSet(repetition: StructureSegment[], repeats: number): string {
  if (isStrideRepetition(repetition)) {
    const run = repetition.find((segment) => stepMeters(segment) != null) as StructureSegment;
    return t('{count} × {distance} strides', { count: repeats, distance: compactExtent(run) });
  }
  const parts = repetition.map((segment) => compactExtent(segment) || formatStepTypeTitle(segment.stepType));
  const body = parts.length === 1 ? parts[0] : `(${parts.join(' + ')})`;
  return `${repeats} × ${body}`;
}

type Chapter = { key: string; segments: StructureSegment[]; weight: number; groupWeight: number };

/**
 * One chapter per step outside a set and one per set, with the set of the longest total time as the main set.
 * Empty when the workout has no repeat set (a single-step run needs no ruler).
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

  const main = chapters.reduce<Chapter | null>((best, chapter) => (chapter.groupWeight > (best?.groupWeight ?? 0) ? chapter : best), null);
  if (!main) return [];

  return chapters.map((chapter) => {
    const first = chapter.segments[0];
    const type = (first.stepType || '').trim().toLowerCase();
    let label = '';
    if (first.groupKey && first.repeat) {
      label = describeSet(chapter.segments.filter((member) => member.repeat?.index === 1), first.repeat?.total ?? 1);
    } else if (!first.groupKey && (type === 'warmup' || type === 'cooldown')) {
      label = [formatStepTypeTitle(first.stepType), compactExtent(first)].filter(Boolean).join(' ');
    }
    return { key: chapter.key, weight: chapter.weight, label, main: chapter === main };
  });
}

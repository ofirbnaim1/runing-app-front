import { t } from '../../i18n/i18n.ts';
import { formatDistance, formatDuration } from './workout-step-utils.ts';
import { formatDurationUnits, formatPaceClock } from '../../utils/formatters.ts';
import { formatStepTypeTitle } from './step-labels.ts';
import type { StructureSegment } from './builder-structure.ts';

// How the structure chart draws a planned workout: a repeat set of MOTIF_MIN_REPEATS or more becomes one capsule
// that shows a single repetition (the motif), so a 10 × 4-step fartlek reads as four blocks, not a comb of forty.
// The main set is the focus: warm-up, cool-down and short easy steps shrink to slivers and the main set takes at
// least 60% of the width. Three fixed floors: the target pace above the chart, nothing inside a block, and a ruler
// under it with each chapter's name and length (a sliver's only in its title).

/** Repeat sets with at least this many repetitions fold into one motif. */
export const MOTIF_MIN_REPEATS = 2;

/** Width of a warm-up, cool-down or short easy step outside the sets: a sliver, details on hover / tap. */
export const STRIP_PX = 10;
/** Inside the main set, a work step keeps at least this width (its pace and length fit) and a rest this one. */
export const MAIN_WORK_MIN_PX = 40;
export const MAIN_REST_MIN_PX = 16;
/** The main set takes at least 60% of the drawn width: 1.5 × everything else that is not a sliver. */
const MAIN_SHARE_FACTOR = 1.5;
/** A step of a main part without a set (a progression) keeps this width, so its pace above it always fits. */
export const MAIN_STEP_MIN_PX = 34;

const REST_STEP_TYPES = new Set(['recover', 'recovery', 'rest']);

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
  /** "Warmup", "Run", a set's work steps ("4 × (400 m · 1 km · 400 m)"). */
  label: string;
  /** The second line: "20′", "2.00 km", or a set's rests ("Rests 60″ · 60″ · 4′"); '' when there is nothing to add. */
  detail: string;
  main: boolean;
  /** Drawn as a STRIP_PX sliver: warm-up / cool-down, or an easy step shorter than the main set, outside the sets. */
  strip: boolean;
  /** flex-grow for a chapter that is not a sliver; the main set's is raised to 60% of the width. */
  grow: number;
  /** The drawn items of the chapter: its step's key, a set's group key, or every step of a main part without a set. */
  members: string[];
  /** The step-list link keys of the chapter's steps (one per step of a round for a set). */
  linkKeys: string[];
  /** Main part without a set: each step's height by pace (faster = taller), by segment key. */
  heights?: Record<string, number>;
};

/** A rest between the work of a set (recover / rest step, or a step at recovery intensity). */
const FLOAT_FEEL_LABELS: Readonly<Record<string, string>> = { medium: 'Medium', med: 'Medium', fast: 'Fast' };

/** "Medium" / "Fast" for a recovery run at a feel above easy (a float, 1m@medium): it is running, never "rest". */
export function floatFeelOf(step: { stepType?: string | null; plannedNotes?: string | null; effortLabel?: string | null }): string | null {
  if (!REST_STEP_TYPES.has((step.stepType || '').trim().toLowerCase())) return null;
  // An assigned workout may carry the feel only as its resolved effort ("Medium"), with no planned notes.
  return FLOAT_FEEL_LABELS[(step.plannedNotes ?? '').trim().toLowerCase()]
    ?? FLOAT_FEEL_LABELS[(step.effortLabel ?? '').trim().toLowerCase()]
    ?? null;
}

export function isRestSegment(segment: Pick<StructureSegment, 'stepType' | 'intensity'>) {
  return segment.intensity === 'recovery' || REST_STEP_TYPES.has((segment.stepType || '').trim().toLowerCase());
}

export type FocusInput = { weight: number; main: boolean; bookend: boolean; easy: boolean };

/**
 * Main-set focus (option A): warm-up and cool-down outside the sets, and easy steps shorter than the main set,
 * become slivers; when the main set is the longest of what is left, it grows to at least 60% of the width.
 */
export function planFocus(chapters: FocusInput[]): Array<{ strip: boolean; grow: number }> {
  const main = chapters.find((chapter) => chapter.main);
  if (!main) return chapters.map((chapter) => ({ strip: false, grow: Math.max(chapter.weight, 1) }));
  const strips = chapters.map((chapter) => !chapter.main && (chapter.bookend || (chapter.easy && chapter.weight < main.weight)));
  const others = chapters.filter((chapter, index) => !chapter.main && !strips[index]);
  const otherWeight = others.reduce((total, chapter) => total + Math.max(chapter.weight, 1), 0);
  const boost = others.every((chapter) => chapter.weight <= main.weight);
  const mainGrow = boost ? Math.max(main.weight, otherWeight * MAIN_SHARE_FACTOR) : main.weight;
  return chapters.map((chapter, index) => ({ strip: strips[index], grow: Math.max(chapter.main ? mainGrow : chapter.weight, 1) }));
}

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

/** "2m", "45s", "90s", "2m30s", "400 m", "1.50 km"; '' for a lap-button or open step. */
export function compactExtent(segment: StructureSegment): string {
  if (segment.advancementType === 'lap_button_press') return '';
  const value = Number(segment.durationValue);
  if (!Number.isFinite(value) || value <= 0) return '';
  switch (segment.durationUnit) {
    case 'minutes':
    case 'seconds': {
      const seconds = Math.round(segment.durationUnit === 'minutes' ? value * 60 : value);
      return formatDurationUnits(seconds);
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

/** A set run hard for 30 seconds or less is strides too ("4 × 20s"). */
export const STRIDE_MAX_SECONDS = 30;

/** Strides come back on a short easy return; a rest longer than this (hill sprints, 30″ with 3′ down) is a main set. */
export const STRIDE_MAX_REST_SECONDS = 120;
export const STRIDE_MAX_REST_METERS = 400;

function restTooLong(step: StrideStep): boolean {
  const meters = stepMeters(step);
  if (meters != null) return meters > STRIDE_MAX_REST_METERS;
  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return false;
  const seconds = step.durationUnit === 'minutes' ? value * 60 : step.durationUnit === 'seconds' ? value : 0;
  return seconds > STRIDE_MAX_REST_SECONDS;
}

/**
 * One repetition of a set whose every running step (not rest or recovery) is up to 100 m or up to 30 seconds,
 * with no rest over 2 minutes.
 */
export function isStrideRepetition(repetition: ReadonlyArray<StrideStep>): boolean {
  const isRestStep = (step: StrideStep) => /^(recover|rest)/.test((step.stepType || '').trim().toLowerCase());
  const running = repetition.filter((step) => !isRestStep(step));
  if (repetition.some((step) => isRestStep(step) && restTooLong(step))) return false;
  return running.length > 0 && running.every((step) => {
    const meters = stepMeters(step);
    if (meters != null) return meters <= STRIDE_MAX_METERS;
    const value = Number(step.durationValue);
    return step.durationUnit === 'seconds' && Number.isFinite(value) && value > 0 && value <= STRIDE_MAX_SECONDS;
  });
}

/**
 * "4 × (400 m · 1 km · 400 m)" with the rests apart, "10 × (2′ + 1′ + 1′ + 1′)" when the set has no rest,
 * "3 × 100 m strides"; falls back to the step names when the steps have no length.
 */
export function describeSet(repetition: StructureSegment[], repeats: number): string {
  if (isStrideRepetition(repetition)) {
    const run = (repetition.find((segment) => stepMeters(segment) != null) ?? repetition.find((segment) => !isRestSegment(segment)) ?? repetition[0]) as StructureSegment;
    return t('{count} × {distance} strides', { count: repeats, distance: compactExtent(run) });
  }
  const work = repetition.filter((segment) => !isRestSegment(segment));
  const shown = work.length > 0 && work.length < repetition.length ? work : repetition;
  const parts = shown.map((segment) => compactExtent(segment) || formatStepTypeTitle(segment.stepType));
  const body = parts.length === 1 ? parts[0] : `(${parts.join(shown === work ? ' · ' : ' + ')})`;
  return `${repeats} × ${body}`;
}

/** "Rests 60″ · 60″ · 4′" for a set whose work and rests alternate; '' when describeSet already lists everything. */
export function describeRests(repetition: StructureSegment[]): string {
  const rests = repetition.filter((segment) => isRestSegment(segment));
  if (rests.length === 0 || rests.length === repetition.length) return '';
  // A float reads with its feel ("1m Medium"); only real rests are called rests.
  const floats = rests.map((segment) => floatFeelOf(segment));
  if (floats.every(Boolean)) {
    const extents = rests.map((segment, index) => (compactExtent(segment) ? `${compactExtent(segment)} ${t(floats[index]!)}` : '')).filter(Boolean);
    return [...new Set(extents)].join(' · ');
  }
  const parts = rests.map((segment) => compactExtent(segment)).filter(Boolean);
  return parts.length > 0 ? t('Rests {list}', { list: parts.join(' · ') }) : '';
}

type Chapter = { key: string; segments: StructureSegment[]; weight: number; groupWeight: number; run?: boolean };

const SIDE_TYPES = new Set(['warmup', 'cooldown', 'recover', 'recovery', 'rest']);

const isSideSegment = (segment: StructureSegment) => SIDE_TYPES.has((segment.stepType || '').trim().toLowerCase()) || segment.intensity === 'recovery';
const isBookendSegment = (segment: StructureSegment) => ['warmup', 'cooldown'].includes((segment.stepType || '').trim().toLowerCase());

/** Every step strictly faster than the one before it (at least two paced steps). */
export function isProgression(paces: ReadonlyArray<number | null | undefined>): boolean {
  if (paces.length < 2 || paces.some((pace) => !pace)) return false;
  return paces.every((pace, index) => index === 0 || (pace as number) < (paces[index - 1] as number));
}

/** "Progression" when every step is faster, "Steady run" when all share one pace, else "Main part". */
export function nameRun(paces: ReadonlyArray<number | null | undefined>): string {
  if (isProgression(paces)) return t('Progression');
  if (paces.length > 0 && paces.every((pace) => pace && pace === paces[0])) return t('Steady run');
  return t('Main part');
}

/** The main part of a workout without a set: "Progression · 6 segments", "1:40:00 · 3:10 to 2:45". */
function describeRun(segments: StructureSegment[]): { label: string; detail: string } {
  // The rests between the running steps are part of the stretch but not counted or named by.
  const running = segments.filter((segment) => !isSideSegment(segment));
  const paces = running.map((segment) => segment.paceSecondsPerKm);
  const label = `${nameRun(paces)} · ${t('{count} segments', { count: running.length })}`;
  const timed = segments.every((segment) => segment.durationUnit === 'minutes' || segment.durationUnit === 'seconds');
  const first = paces[0];
  const last = paces[paces.length - 1];
  const parts = [timed ? formatDuration(sumWeights(segments)) : ''];
  if (first && last && first !== last) parts.push(t('{from} to {to}', { from: formatPaceClock(first), to: formatPaceClock(last) }));
  return { label, detail: parts.filter(Boolean).join(' · ') };
}

/** Heights by pace across the steps of a main part without a set (faster = taller). */
function runHeights(segments: StructureSegment[]): Record<string, number> | undefined {
  const entries = motifHeights(segments).filter((step) => step.heightPercent != null).map((step) => [step.segment.key, step.heightPercent as number]);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/**
 * One chapter per step outside a set and one per set; without a set, the consecutive running steps between warm-up
 * and cool-down are one main chapter ("Progression · 6 segments"). Every chapter gets a name and a length.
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

  // The main chapter is the longest set that is not strides; without one, the longest stretch of consecutive
  // running steps outside the sets (a progression's six blocks, or the single 16 km step of a long run). Rests
  // between those running steps belong to the stretch, so a fartlek written step by step (run, float, run, float…)
  // is one main chapter and not a chapter per step.
  const longestSet = chapters.reduce<Chapter | null>((best, chapter) => {
    if (!chapter.groupWeight || isStrideRepetition(chapter.segments.filter((member) => member.repeat?.index === 1))) return best;
    return chapter.groupWeight > (best?.groupWeight ?? 0) ? chapter : best;
  }, null);
  let main = longestSet;
  if (!main) {
    const single = (chapter: Chapter) => !chapter.segments[0].groupKey && !isSideSegment(chapter.segments[0]);
    const inner = (chapter: Chapter) => !chapter.segments[0].groupKey && !isBookendSegment(chapter.segments[0]);
    let best: { start: number; end: number; weight: number } | null = null;
    for (let start = 0; start < chapters.length; start += 1) {
      if (!single(chapters[start])) continue;
      let end = start;
      for (let next = start + 1; next < chapters.length && inner(chapters[next]); next += 1) {
        if (single(chapters[next])) end = next;
      }
      // The float after the last run closes the set (up to the cool-down); a rest before the first run does not.
      while (end + 1 < chapters.length && inner(chapters[end + 1])) end += 1;
      const weight = chapters.slice(start, end + 1).reduce((total, chapter) => total + chapter.weight, 0);
      if (!best || weight > best.weight) best = { start, end, weight };
      start = end;
    }
    if (best && best.end > best.start) {
      const run = chapters.slice(best.start, best.end + 1);
      main = { key: `run:${run[0].key}`, segments: run.flatMap((chapter) => chapter.segments), weight: best.weight, groupWeight: 0, run: true };
      chapters.splice(best.start, run.length, main);
    } else if (best) {
      main = chapters[best.start];
    }
  }

  const focus = planFocus(chapters.map((chapter) => {
    const first = chapter.segments[0];
    const type = (first.stepType || '').trim().toLowerCase();
    const outside = !first.groupKey;
    return {
      weight: chapter.weight,
      main: chapter === main,
      bookend: outside && (type === 'warmup' || type === 'cooldown'),
      easy: outside && (first.intensity !== 'hard' || isRestSegment(first)),
    };
  }));

  return chapters.map((chapter, index) => {
    const first = chapter.segments[0];
    const repetition = chapter.segments.filter((member) => member.repeat?.index === 1);
    const text = chapter.run
      ? describeRun(chapter.segments)
      : first.groupKey && first.repeat
        ? { label: describeSet(repetition, first.repeat.total), detail: describeRests(repetition) }
        : { label: formatStepTypeTitle(first.stepType), detail: compactExtent(first) };
    const steps = first.groupKey ? repetition : chapter.segments;
    return {
      key: chapter.key,
      weight: chapter.weight,
      ...text,
      main: chapter === main,
      ...focus[index],
      members: chapter.run ? chapter.segments.map((segment) => segment.key) : [chapter.key],
      linkKeys: steps.map((segment) => segment.linkKey ?? segment.key),
      ...(chapter.run ? { heights: runHeights(chapter.segments) } : {}),
    };
  });
}

/** "Warm." / "חימ׳": the first word cut to three letters, for a chapter too narrow for its name; formulas stay whole. */
export function abbreviateChapter(label: string): string {
  // "4 × 100 m strides" too narrow reads as the word alone; the count is in the blocks.
  if (/strides$/i.test(label.trim())) return 'Strides';
  if (/\d/.test(label)) return label;
  const word = label.trim().split(/\s+/)[0] ?? '';
  if (word.length <= 4) return word;
  return word.slice(0, 3) + (/[֐-׿]/.test(word) ? '׳' : '.');
}

// The run summary card (owner 2026-12-11, share sketch 7oCaH2gF…): one model for the card on the run page and for
// the images shared from it. Pure, so it runs under node --test; the page card and the canvas renderer only draw it.
import type { StepBlock } from '../../utils/plannedVsActualSummary.ts';
import { isStride, valueTone } from '../workouts/review/segment-ladder.ts';
import { repLengthCode } from '../workouts/review/execution-columns.ts';

export type StripKind = 'easy' | 'work' | 'recovery' | 'stride';
export type StripPart = 'warmup' | 'main' | 'cooldown';
/** The pace letter's colour key, as StructureStrip's `paceTone` gives it. */
export type StripTone = 'e' | 'm' | 't' | 'k' | 'i' | 'r' | 'x';
/**
 * One bar of the structure strip, drawn like the app's StructureStrip (owner 2026-12-15): `part` is its chapter,
 * width follows `weight` (km run), height 0..1 is the effort of its target pace, `tone` its colour.
 */
export type StripBar = { kind: StripKind; part: StripPart; weight: number; height: number; tone?: StripTone };

/** StructureStrip's bar heights in its 22px row, by tone; an easy bar is 9 and a rest 5. One source with the app's strip. */
export const STRIP_TONE_HEIGHT: Record<StripTone, number> = { e: 9, m: 14, t: 17, k: 18, i: 20, r: 22, x: 14 };
export const STRIP_ROW = 22;

/** The tone of a work block from its target's label ("I", "T+5s", "10K", "3:50"); no target reads as easy. */
export function stripTone(label: string | null | undefined): StripTone {
  const text = (label ?? '').trim().toUpperCase();
  if (!text) return 'e';
  const letter = /^(HM|\d+K|[EMTIR])(?![A-Z])/.exec(text)?.[1] ?? '';
  if (letter === 'E') return 'e';
  if (letter === 'M' || letter === 'HM') return 'm';
  if (letter === 'T') return 't';
  if (/^\d+K$/.test(letter)) return 'k';
  if (letter === 'I') return 'i';
  if (letter === 'R') return 'r';
  return 'x';
}

export type RepTone = 'good' | 'fast' | 'slow' | null;
export type MainRep = { length: string; paceSeconds: number; targetSeconds: number | null; avgHr: number | null; tone: RepTone; distanceKm: number };
export type MainGroup = { length: string; reps: MainRep[]; avgPaceSeconds: number; bestPaceSeconds: number; avgHr: number | null };
export type MainSet = {
  reps: MainRep[];
  groups: MainGroup[];
  /** "5×2K › 8×(1.5K+500m)": the set as codes write it, from the planned lengths. */
  label: string;
  distanceKm: number;
  avgPaceSeconds: number;
  /** Reps with a target, and how many of them landed in range (null when none had a target). */
  withTarget: number;
  inRange: number;
};

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown): value is number => finite(value) && value > 0;

/** km a block covered: the actual distance, else the planned one. */
function blockKm(block: StepBlock): number {
  if (positive(block.actualDistanceKm)) return block.actualDistanceKm;
  if (positive(block.plannedDistanceKm)) return block.plannedDistanceKm;
  return 0;
}

/** The reps of the main part: run work blocks, without Strides (never the main part). */
export function mainReps(blocks: ReadonlyArray<StepBlock>): StepBlock[] {
  return blocks.filter((block) => block.kind === 'work' && !isStride(block) && positive(block.actualPaceSeconds));
}

/**
 * A rep against its target, by the server's own verdict (the run page's "13 of 21 in range" counts the same):
 * in range, else faster or slower by the sign of its deviation. Null without a pace target.
 */
function repTone(block: StepBlock): RepTone {
  if (block.targetUnit !== 'pace' || block.status === 'none' || block.status === 'not_run') return null;
  if (block.status === 'in_range') return 'good';
  if (finite(block.deviation) && block.deviation !== 0) return block.deviation < 0 ? 'fast' : 'slow';
  return valueTone(block.actualPaceSeconds, block);
}

const targetMid = (block: StepBlock) => (block.targetUnit === 'pace' && positive(block.targetFast) && positive(block.targetSlow) && !block.oneSided
  ? (block.targetFast + block.targetSlow) / 2
  : null);

/**
 * Compresses a run of lengths into its repeating units: [2K×5, then (1.5K, 500m)×8] -> "5×2K › 8×(1.5K+500m)".
 * Tries a unit of one, then two lengths, at each position; a unit that does not repeat stays as it is.
 */
export function structureLabel(lengths: ReadonlyArray<string>): string {
  return structureParts(lengths).map((part) => part.label).join(' › ');
}

/** The units of `structureLabel`, each with the reps it covers (for the brackets under the reps chart). */
export function structureParts(lengths: ReadonlyArray<string>): Array<{ label: string; start: number; count: number }> {
  const parts: Array<{ label: string; start: number; count: number }> = [];
  let i = 0;
  while (i < lengths.length) {
    let best = { size: 1, count: 1 };
    for (const size of [1, 2]) {
      if (i + size > lengths.length) continue;
      const unit = lengths.slice(i, i + size);
      if (size === 2 && unit[0] === unit[1]) continue;
      let count = 1;
      while (i + (count + 1) * size <= lengths.length && lengths.slice(i + count * size, i + (count + 1) * size).every((v, k) => v === unit[k])) count += 1;
      if (size > 1 && count < 2) continue;
      if (count * size > best.count * best.size || (count > 1 && count * size === best.count * best.size && size < best.size)) best = { size, count };
    }
    const unit = lengths.slice(i, i + best.size);
    const body = best.size === 1 ? unit[0] : `(${unit.join('+')})`;
    parts.push({ label: best.count > 1 ? `${best.count}×${body}` : body, start: i, count: best.size * best.count });
    i += best.size * best.count;
  }
  return parts;
}

export function buildMainSet(blocks: ReadonlyArray<StepBlock>): MainSet | null {
  const work = mainReps(blocks);
  if (work.length === 0) return null;
  const reps: MainRep[] = work.map((block) => ({
    length: repLengthCode(block) || '—',
    paceSeconds: block.actualPaceSeconds as number,
    targetSeconds: targetMid(block),
    avgHr: positive(block.avgHr) ? block.avgHr : null,
    tone: repTone(block),
    distanceKm: blockKm(block),
  }));
  const order: string[] = [];
  for (const rep of reps) if (!order.includes(rep.length)) order.push(rep.length);
  const groups: MainGroup[] = order.map((length) => {
    const items = reps.filter((rep) => rep.length === length);
    const hrs = items.map((rep) => rep.avgHr).filter(positive);
    return {
      length,
      reps: items,
      avgPaceSeconds: weightedPace(items),
      bestPaceSeconds: Math.min(...items.map((rep) => rep.paceSeconds)),
      avgHr: hrs.length > 0 ? Math.round(hrs.reduce((sum, hr) => sum + hr, 0) / hrs.length) : null,
    };
  });
  const toned = reps.filter((rep) => rep.tone != null);
  return {
    reps,
    groups,
    label: structureLabel(reps.map((rep) => rep.length)),
    distanceKm: reps.reduce((sum, rep) => sum + rep.distanceKm, 0),
    avgPaceSeconds: weightedPace(reps),
    withTarget: toned.length,
    inRange: toned.filter((rep) => rep.tone === 'good').length,
  };
}

/** Distance-weighted pace (a 2K rep counts four times a 500m rep); a plain mean when no rep has a distance. */
function weightedPace(reps: ReadonlyArray<MainRep>): number {
  const km = reps.reduce((sum, rep) => sum + rep.distanceKm, 0);
  if (km > 0) return reps.reduce((sum, rep) => sum + rep.paceSeconds * rep.distanceKm, 0) / km;
  return reps.reduce((sum, rep) => sum + rep.paceSeconds, 0) / reps.length;
}

/**
 * The strip of the run as it was run, in order (warm-up first), in the language of the app's StructureStrip (owner
 * 2026-12-15): a warm-up chapter (its easy bar, then the Strides as thin ticks), the main part (each rep as tall and
 * coloured as its target pace, each rest a faint low bar), a cool-down chapter. Widths follow the km run. The jogs
 * between Strides are part of the Strides and draw no bar. Empty for a run without steps.
 */
export function buildStrip(blocks: ReadonlyArray<StepBlock>): StripBar[] {
  const bars: StripBar[] = [];
  let afterStride = false;
  for (const block of blocks) {
    const weight = blockKm(block);
    if (block.kind === 'work' && isStride(block)) {
      bars.push({ kind: 'stride', part: 'warmup', weight: Math.max(weight, 0.01), height: 15 / STRIP_ROW });
      afterStride = true;
      continue;
    }
    if (block.kind === 'recovery' && afterStride) continue;
    afterStride = false;
    if (weight <= 0) continue;
    if (block.kind === 'warmup' || block.kind === 'cooldown') bars.push({ kind: 'easy', part: block.kind, weight, height: 9 / STRIP_ROW });
    else if (block.kind === 'recovery') bars.push({ kind: 'recovery', part: 'main', weight, height: 5 / STRIP_ROW });
    else {
      const tone = stripTone(block.targetLabel);
      bars.push({ kind: 'work', part: 'main', weight, height: STRIP_TONE_HEIGHT[tone] / STRIP_ROW, tone });
    }
  }
  return bars;
}

/** The code's type ("FRTK" in "FRTK·2K@3:50›…"); empty when the name is not a workout code. */
export function workoutTypeCode(name: string | null | undefined): string {
  const match = /^\s*([A-Z]{3,5})\s*·/.exec(name ?? '');
  return match ? match[1] : '';
}

/**
 * The name on a shared image (owner 2026-12-11): the code without its paces, "FRTK · 5×2K › 8×(1.5K+500m)", so a
 * 196-character code still reads on a 1080px card. Any other name stays as it is.
 */
export function shareTitle(name: string, main: MainSet | null): string {
  const type = workoutTypeCode(name);
  if (!type || !main || !main.label) return name.trim();
  const label = main.reps.length > 0 ? foldedStructureLabel(main.reps.map((rep) => rep.length)) : main.label;
  const title = `${type} · ${label}`;
  // A chain that stays long even folded would shrink to a hairline on a story: the type alone still reads.
  return title.length > SHARE_TITLE_MAX ? type : title;
}

/** The longest name a shared image carries (owner 2026-12-14). */
export const SHARE_TITLE_MAX = 28;

/**
 * `structureLabel` with whole units folded once more: "2m › 3×1m" seven times in a row reads "7×(2m+3×1m)"
 * (owner 2026-12-14: on a story the full chain shrank until nobody could read it). Only the shared image's name
 * uses it; the brackets under the reps chart keep one unit each.
 */
export function foldedStructureLabel(lengths: ReadonlyArray<string>): string {
  const labels = structureParts(lengths).map((part) => part.label);
  const out: string[] = [];
  let i = 0;
  while (i < labels.length) {
    let best = { size: 1, count: 1 };
    for (const size of [2, 3]) {
      let count = 1;
      while (i + (count + 1) * size <= labels.length && labels.slice(i + count * size, i + (count + 1) * size).every((value, k) => value === labels[i + k])) count += 1;
      if (count > 1 && count * size > best.count * best.size) best = { size, count };
    }
    out.push(best.count > 1 ? `${best.count}×(${labels.slice(i, i + best.size).join('+')})` : labels[i]);
    i += best.size * best.count;
  }
  return out.join(' › ');
}

/** Carousel pages of the reps table: at most `perPage` reps a page. */
export function repPages<T>(reps: ReadonlyArray<T>, perPage = 8): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < reps.length; i += perPage) pages.push(reps.slice(i, i + perPage));
  return pages;
}

/** A main part worth its own card: at least two reps. */
export const hasMainCard = (main: MainSet | null): main is MainSet => Boolean(main && main.reps.length >= 2);

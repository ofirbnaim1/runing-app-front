// The segments card as a rep ladder (approved sketch E4, 2026-10-21): one neutral summary line for the main part,
// a row per work segment with its number, its planned length and a dot placed against that segment's own target,
// the rests folded into one line and the warm-up and cool-down in a short list below.
import type { StepBlock } from '../../../utils/plannedVsActualSummary.ts';
import { paceClock } from '../../../utils/workoutReview.ts';
import { formatDuration } from '../../../utils/formatters.ts';
import { t } from '../../../i18n/i18n.ts';

/** The target band sits in the middle of the track: from BAND_START to BAND_END percent, measured from the fast side. */
export const BAND_START = 37.5;
export const BAND_END = 62.5;
/** Seconds (or beats) outside the band that push the dot to the end of the track. */
const OUTSIDE_FULL = 20;
/** Range for a one-sided (easy) target: "5:50+" is in range up to this much slower. */
const ONE_SIDED_SPAN = 30;

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The range the server accepts as "in target": the planned target widened by its tolerance on both sides (an easy,
 * one-sided target only on its fast side). Null without a target.
 */
export function acceptedRange(block: Pick<StepBlock, 'targetUnit' | 'targetFast' | 'targetSlow' | 'oneSided' | 'tolerance'>): { low: number; high: number } | null {
  if (!finite(block.targetFast) || !finite(block.targetSlow) || block.targetUnit == null) return null;
  const tolerance = finite(block.tolerance) && block.tolerance > 0 ? block.tolerance : 0;
  const low = Math.min(block.targetFast, block.targetSlow) - tolerance;
  const high = block.oneSided
    ? Math.max(block.targetFast, block.targetSlow, low + ONE_SIDED_SPAN)
    : Math.max(block.targetFast, block.targetSlow) + tolerance;
  return { low, high };
}

/**
 * Where the dot sits on the track, in percent from its fast side (the right in RTL): inside the target band when the
 * value is in range, outside it by how far it missed. Faster pace or higher heart rate is the fast side. Null when the
 * segment has no target or no value.
 */
export function dotPosition(value: number | null | undefined, block: Pick<StepBlock, 'targetUnit' | 'targetFast' | 'targetSlow' | 'oneSided' | 'tolerance'>): number | null {
  const range = acceptedRange(block);
  if (!finite(value) || range == null) return null;
  const { low, high } = range;
  // Distance towards the slow side: a larger pace (seconds per km) is slower, a lower heart rate is "slower".
  const slowward = block.targetUnit === 'hr' ? high - value : value - low;
  const width = high - low;
  if (slowward < 0) return clamp(BAND_START + (slowward / OUTSIDE_FULL) * BAND_START, 4, 96);
  if (slowward > width) return clamp(BAND_END + ((slowward - width) / OUTSIDE_FULL) * (100 - BAND_END), 4, 96);
  return width > 0 ? BAND_START + (slowward / width) * (BAND_END - BAND_START) : (BAND_START + BAND_END) / 2;
}

/** The tone of a value against a segment's range: 'good' inside, 'fast' or 'slow' outside, null without a target. */
export function valueTone(value: number | null | undefined, block: Pick<StepBlock, 'targetUnit' | 'targetFast' | 'targetSlow' | 'oneSided' | 'tolerance'>): 'good' | 'fast' | 'slow' | null {
  const position = dotPosition(value, block);
  if (position == null) return null;
  if (position < BAND_START) return 'fast';
  if (position > BAND_END) return 'slow';
  return 'good';
}

/**
 * A segment's dot and colour. The server's verdict wins, so the row colours always agree with the "8/10 in target"
 * count: an in-range segment stays on the band, a missed one sits just outside it on the side it missed.
 */
export function segmentMark(value: number | null | undefined, block: Pick<StepBlock, 'targetUnit' | 'targetFast' | 'targetSlow' | 'oneSided' | 'tolerance' | 'status' | 'deviation'>): { position: number; tone: 'good' | 'fast' | 'slow' } | null {
  const position = dotPosition(value, block);
  if (position == null) return null;
  const tone = valueTone(value, block)!;
  if (block.status === 'in_range') return { position: clamp(position, BAND_START, BAND_END), tone: 'good' };
  if ((block.status === 'slight' || block.status === 'big') && tone === 'good') {
    const side = finite(block.deviation) && block.deviation !== 0
      ? (block.targetUnit === 'hr' ? (block.deviation > 0 ? 'fast' : 'slow') : (block.deviation < 0 ? 'fast' : 'slow'))
      : position < 50 ? 'fast' : 'slow';
    return { position: side === 'fast' ? BAND_START - 3 : BAND_END + 3, tone: side };
  }
  return { position, tone };
}

/** "800 m", "1.2 km", or the planned length as written ("90 sec") when the segment is not planned by distance. */
export function plannedLengthLabel(block: Pick<StepBlock, 'plannedDistanceKm' | 'splitLabel'>): string {
  const km = block.plannedDistanceKm;
  if (finite(km) && km > 0) {
    if (km < 1) return t('{value} m', { value: Math.round(km * 1000) });
    return t('{value} km', { value: Number.isInteger(km) ? km.toFixed(1) : String(Math.round(km * 10) / 10) });
  }
  return block.splitLabel;
}

export type LadderSummary = {
  /** "10 × 800 m" when every work segment has the same length, else "7 segments"; '' for a single segment. */
  name: string;
  /** "8/10": work segments in range out of the judged ones; '' when none is judged. */
  hits: string;
  /** Total distance of the work segments, km; null when unknown. */
  distanceKm: number | null;
  /** Their average pace "5:38"; '' when unknown. */
  avgPace: string;
};

/** The work segments make the ladder; a workout without work steps shows all of its non-rest steps. */
export function ladderBlocks(blocks: ReadonlyArray<StepBlock>): StepBlock[] {
  const work = blocks.filter((block) => block.kind === 'work');
  return work.length > 0 ? work : blocks.filter((block) => block.kind !== 'recovery');
}

/** Warm-up and cool-down, listed under the ladder; empty when they are already on it. */
export function endBlocks(blocks: ReadonlyArray<StepBlock>): StepBlock[] {
  return blocks.some((block) => block.kind === 'work') ? blocks.filter((block) => block.kind === 'warmup' || block.kind === 'cooldown') : [];
}

export function ladderSummary(ladder: ReadonlyArray<StepBlock>): LadderSummary {
  const lengths = new Set(ladder.map(plannedLengthLabel));
  const name = ladder.length <= 1 ? ''
    : lengths.size === 1 ? `${ladder.length} × ${plannedLengthLabel(ladder[0])}`
    : t('{count} segments', { count: ladder.length });
  const judged = ladder.filter((block) => block.status !== 'none' && block.status !== 'not_run');
  const inRange = judged.filter((block) => block.status === 'in_range' && !block.partial).length;
  const run = ladder.filter((block) => finite(block.actualDistanceKm) && block.actualDistanceKm > 0);
  const meters = run.reduce((sum, block) => sum + (block.actualDistanceKm ?? 0) * 1000, 0);
  const seconds = run.every((block) => finite(block.actualTimeSeconds)) ? run.reduce((sum, block) => sum + (block.actualTimeSeconds ?? 0), 0) : null;
  return {
    name,
    hits: judged.length > 0 ? `${inRange}/${judged.length}` : '',
    distanceKm: run.length > 0 ? meters / 1000 : null,
    avgPace: meters > 0 && seconds != null && seconds > 0 ? paceClock(seconds / (meters / 1000)) : '',
  };
}

/** "Rests 1:00 · HR 155": the average rest length and heart rate; '' without rests. */
export function restsLine(blocks: ReadonlyArray<StepBlock>): string {
  const rests = blocks.filter((block) => block.kind === 'recovery' && block.status !== 'not_run');
  if (rests.length === 0) return '';
  const times = rests.map((block) => block.actualTimeSeconds).filter(finite);
  const hrs = rests.map((block) => block.avgHr).filter(finite);
  const parts = [times.length > 0 ? formatDuration(Math.round(times.reduce((a, b) => a + b, 0) / times.length)) : null];
  if (hrs.length > 0) parts.push(t('HR {value}', { value: Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) }));
  return t('Rests {list}', { list: parts.filter(Boolean).join(' · ') });
}

/**
 * The hover bubble on the target band: the planned target and the range accepted around it,
 * "Target 3:21 · range 3:16–3:26", "Target 3:35–3:50 · range 3:30–3:55", "Target 5:50+", "Target HR 140–150 · range 135–155".
 */
export function targetTip(block: Pick<StepBlock, 'targetUnit' | 'targetFast' | 'targetSlow' | 'oneSided' | 'tolerance'>): string {
  const range = acceptedRange(block);
  if (range == null || !finite(block.targetFast) || !finite(block.targetSlow)) return '';
  const low = Math.min(block.targetFast, block.targetSlow);
  const high = Math.max(block.targetFast, block.targetSlow);
  const hr = block.targetUnit === 'hr';
  const show = (value: number) => (hr ? String(Math.round(value)) : paceClock(value));
  const span = (from: number, to: number) => (Math.round(from) === Math.round(to) ? show(from) : `${show(from)}–${show(to)}`);
  if (block.oneSided) return t('Target {value}', { value: `${show(low)}+` });
  const target = hr ? t('Target HR {value}', { value: span(low, high) }) : t('Target {value}', { value: span(low, high) });
  const widened = Math.round(range.low) !== Math.round(low) || Math.round(range.high) !== Math.round(high);
  return widened ? `${target} · ${t('range {value}', { value: span(range.low, range.high) })}` : target;
}

/** A lap inside an open segment: "Km 2", or its length ("500 m") when it is the short remainder at the end. */
export function lapLabel(index: number, distanceMeters: number): string {
  return distanceMeters >= 950 ? t('Km {number}', { number: index }) : t('{value} m', { value: Math.round(distanceMeters / 10) * 10 });
}

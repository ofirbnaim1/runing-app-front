// The segments card as a rep ladder (approved sketch E4, 2026-10-21): one neutral summary line for the main part,
// a row per work segment with its number, its planned length and a dot placed against that segment's own target, the
// fast side on the left (sketch R4); a row opens to its km laps and the rest after it; warm-up and cool-down sit below.
import type { WorkoutPlannedVsActualDto } from '../../../api/contracts.ts';
import type { StepBlock } from '../../../utils/plannedVsActualSummary.ts';
import { paceClock } from '../../../utils/workoutReview.ts';
import { ltr, t } from '../../../i18n/i18n.ts';
import { formatDurationUnits } from '../../../utils/formatters.ts';
import { lapSeconds } from '../../../utils/lapTime.ts';
import { feelInPlaceOfTarget } from './segment-ladder-filters.ts';

/** The target band sits in the middle of the track: from BAND_START to BAND_END percent, measured from the fast (left) side. */
export const BAND_START = 37.5;
export const BAND_END = 62.5;
/** Seconds (or beats) outside the band that push the dot to the end of the track. */
const OUTSIDE_FULL = 20;
/** Range for a one-sided (easy) target: "5:50+" is in range up to this much slower. */
const ONE_SIDED_SPAN = 30;

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/** Metres for a pace sum: from the server's pace (measured lap distance), since actualDistanceKm is rounded to 10 m. */
const paceMeters = (block: StepBlock): number =>
  finite(block.actualPaceSeconds) && block.actualPaceSeconds > 0 && finite(block.actualTimeSeconds) && block.actualTimeSeconds > 0
    ? (block.actualTimeSeconds / block.actualPaceSeconds) * 1000
    : (block.actualDistanceKm ?? 0) * 1000;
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
 * Where the dot sits on the track, in percent from its fast side (always the left): inside the target band when the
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
 * How the bar's header "Fast · Target · Slow" fits the bar's width (owner 2026-11-30): one line whenever the three
 * words fit; two lines ("Target" on top, fast and slow under it at the ends) only when they don't, e.g. when an
 * hour-long time widens its column; "Target" alone when even fast and slow side by side don't fit.
 */
export function scaleFit(words: { fast: number; target: number; slow: number }, available: number): 'one' | 'two' | 'target' {
  const gap = 4;
  if (words.fast + words.target + words.slow + 2 * gap <= available) return 'one';
  if (Math.max(words.target, words.fast + words.slow + 2) <= available) return 'two';
  return 'target';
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

/**
 * A distance segment row's length is always the distance run, as Garmin Connect lists it ("5.00 km", "0.84 km");
 * the plan only for a segment not run or a timed one.
 */
export function segmentLengthLabel(block: Pick<StepBlock, 'status' | 'plannedDistanceKm' | 'actualDistanceKm' | 'splitLabel'>): string {
  const actual = block.actualDistanceKm;
  if (block.status !== 'not_run' && finite(block.plannedDistanceKm) && block.plannedDistanceKm > 0 && finite(actual) && actual > 0) {
    return t('{value} km', { value: actual.toFixed(2) });
  }
  return plannedLengthLabel(block);
}

export type LadderSummary = {
  /** "800 m" when every work segment has the same length; '' otherwise or for a single segment (the count is in hits). */
  name: string;
  /** "8/10": work segments in range out of the judged ones, shown as "8/10 segments in target"; '' when none is judged. */
  hits: string;
  /** Total distance of the work segments, km; null when unknown. */
  distanceKm: number | null;
  /** Their average pace "5:38"; '' when unknown. */
  avgPace: string;
  /** Total time of the ones done, seconds (a standing rest counts too); null when unknown. */
  timeSeconds: number | null;
};

/** The work segments make the ladder; a workout without work steps shows all of its non-rest steps. */
export function ladderBlocks(blocks: ReadonlyArray<StepBlock>): StepBlock[] {
  // The ladder's own rows leave the strides out: they stand in a row of their own, after the warm-up (owner 2026-11-30).
  const kept = blocks.filter((block) => !isStride(block));
  const work = kept.filter((block) => block.kind === 'work');
  return work.length > 0 ? work : kept.filter((block) => block.kind !== 'recovery');
}

/**
 * The strides of the run, one row per group of consecutive strides (one repeat), listed under the ladder beside the
 * warm-up and cool-down (owner's rule 2026-10-31: strides are never segments, whatever the workout type).
 */
export type StridesRow = { key: string; stepIndex: number; blocks: StepBlock[]; done: number; distanceKm: number | null; timeSeconds: number | null; avgHr: number | null };

export function stridesRows(blocks: ReadonlyArray<StepBlock>): StridesRow[] {
  const rows: StridesRow[] = [];
  const ordered = [...blocks].filter(isStride).sort((left, right) => left.stepIndex - right.stepIndex);
  for (const block of ordered) {
    const parent = block.repeat?.parentStepIndex ?? null;
    const last = rows[rows.length - 1];
    const lastParent = last ? (last.blocks[0].repeat?.parentStepIndex ?? null) : undefined;
    if (last && lastParent === parent && (parent != null || last.blocks[last.blocks.length - 1].stepIndex === block.stepIndex - 1)) last.blocks.push(block);
    else rows.push({ key: `strides-${block.stepIndex}`, stepIndex: block.stepIndex, blocks: [block], done: 0, distanceKm: null, timeSeconds: null, avgHr: null });
  }
  for (const row of rows) {
    const run = row.blocks.filter((block) => block.status !== 'not_run' && block.status !== 'none');
    row.done = run.length;
    // What the strides added up to (owner 2026-11-02): total distance and time of the ones run, null when unknown.
    const km = run.filter((block) => finite(block.actualDistanceKm) && block.actualDistanceKm > 0);
    const timed = run.filter((block) => finite(block.actualTimeSeconds) && block.actualTimeSeconds > 0);
    row.distanceKm = km.length > 0 ? Math.round(km.reduce((sum, block) => sum + (block.actualDistanceKm ?? 0), 0) * 100) / 100 : null;
    row.timeSeconds = timed.length > 0 ? Math.round(timed.reduce((sum, block) => sum + (block.actualTimeSeconds ?? 0), 0)) : null;
    // Their heart rate too (owner 2026-11-17: every row under the ladder has one), weighted by each stride's time.
    const hr = timed.filter((block) => finite(block.avgHr) && block.avgHr > 0);
    const hrSeconds = hr.reduce((sum, block) => sum + (block.actualTimeSeconds ?? 0), 0);
    row.avgHr = hrSeconds > 0 ? Math.round(hr.reduce((sum, block) => sum + (block.avgHr ?? 0) * (block.actualTimeSeconds ?? 0), 0) / hrSeconds) : null;
  }
  return rows;
}

/** Warm-up and cool-down, listed under the ladder; empty when they are already on it. */
export function endBlocks(blocks: ReadonlyArray<StepBlock>): StepBlock[] {
  return blocks.some((block) => block.kind === 'work') ? blocks.filter((block) => block.kind === 'warmup' || block.kind === 'cooldown') : [];
}

export type ExtraRun = { distanceKm: number; paceSeconds: number | null; avgHr: number | null };

/** Under this the laps after the plan are the watch's end-of-activity sliver, not running worth a row. */
const MIN_EXTRA_KM = 0.1;

/**
 * Running after the workout ended: the laps the server left unassigned that come after the last lap of the plan
 * (the athlete kept going after the cool-down). Null when there is none, or it is too short to count.
 */
export function extraAfterWorkout(plannedVsActual: Pick<WorkoutPlannedVsActualDto, 'groups' | 'unassignedActualLaps'> | null | undefined): ExtraRun | null {
  const planLaps = (plannedVsActual?.groups ?? []).flatMap((group) => group.actualLaps ?? []);
  if (planLaps.length === 0) return null;
  const lastPlanLap = Math.max(...planLaps.map((lap) => lap.lapIndex));
  const laps = (plannedVsActual?.unassignedActualLaps ?? []).filter((lap) => lap.lapIndex > lastPlanLap);
  const distanceKm = laps.reduce((sum, lap) => sum + (lap.distanceKm > 0 ? lap.distanceKm : 0), 0);
  if (distanceKm < MIN_EXTRA_KM) return null;
  const seconds = laps.reduce((sum, lap) => sum + (lap.timeSeconds > 0 ? lapSeconds(lap) : 0), 0);
  const timed = laps.filter((lap) => lap.avgHr > 0 && lap.timeSeconds > 0);
  const hrSeconds = timed.reduce((sum, lap) => sum + lap.timeSeconds, 0);
  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    paceSeconds: seconds > 0 ? seconds / distanceKm : null,
    avgHr: hrSeconds > 0 ? Math.round(timed.reduce((sum, lap) => sum + lap.avgHr * lap.timeSeconds, 0) / hrSeconds) : null,
  };
}

export function ladderSummary(ladder: ReadonlyArray<StepBlock>): LadderSummary {
  const lengths = new Set(ladder.map(plannedLengthLabel));
  const name = ladder.length > 1 && lengths.size === 1 ? plannedLengthLabel(ladder[0]) : '';
  // A segment by feel has no target, so it is neither in nor out of one (owner 2026-11-30).
  const judged = ladder.filter((block) => block.status !== 'none' && block.status !== 'not_run' && feelInPlaceOfTarget(block) == null);
  const inRange = judged.filter((block) => block.status === 'in_range' && !block.partial).length;
  const run = ladder.filter((block) => finite(block.actualDistanceKm) && block.actualDistanceKm > 0);
  const meters = run.reduce((sum, block) => sum + (block.actualDistanceKm ?? 0) * 1000, 0);
  const pacedMeters = run.reduce((sum, block) => sum + paceMeters(block), 0);
  const seconds = run.every((block) => finite(block.actualTimeSeconds)) ? run.reduce((sum, block) => sum + (block.actualTimeSeconds ?? 0), 0) : null;
  const total = ladder.reduce((sum, block) => sum + (block.status !== 'not_run' && finite(block.actualTimeSeconds) && block.actualTimeSeconds > 0 ? block.actualTimeSeconds : 0), 0);
  return {
    timeSeconds: total > 0 ? Math.round(total) : null,
    name,
    hits: judged.length > 0 ? `${inRange}/${judged.length}` : '',
    distanceKm: run.length > 0 ? meters / 1000 : null,
    avgPace: pacedMeters > 0 && seconds != null && seconds > 0 ? paceClock(seconds / (pacedMeters / 1000)) : '',
  };
}

/**
 * The whole workout as "All" lists it (owner 2026-11-21: the line under the title follows the picked chip): every step
 * run plus the running after the workout, its km, time and their average, as the watch sums the activity.
 */
export function wholeSummary(blocks: ReadonlyArray<StepBlock>, extra: ExtraRun | null | undefined): Pick<LadderSummary, 'distanceKm' | 'avgPace' | 'timeSeconds'> {
  const ran = blocks.filter((block) => block.status !== 'not_run');
  let meters = ran.reduce((sum, block) => sum + (finite(block.actualDistanceKm) && block.actualDistanceKm > 0 ? block.actualDistanceKm * 1000 : 0), 0);
  let seconds = ran.reduce((sum, block) => sum + (finite(block.actualTimeSeconds) && block.actualTimeSeconds > 0 ? block.actualTimeSeconds : 0), 0);
  if (extra && extra.distanceKm > 0) {
    meters += extra.distanceKm * 1000;
    if (extra.paceSeconds != null && extra.paceSeconds > 0) seconds += extra.paceSeconds * extra.distanceKm;
  }
  return {
    distanceKm: meters > 0 ? meters / 1000 : null,
    timeSeconds: seconds > 0 ? Math.round(seconds) : null,
    avgPace: meters > 0 && seconds > 0 ? paceClock(seconds / (meters / 1000)) : '',
  };
}

/** The rest that follows a work segment (the recovery step right after it), or null when the next step is not a rest. */
export function restAfter(blocks: ReadonlyArray<StepBlock>, block: StepBlock): StepBlock | null {
  const next = blocks[blocks.indexOf(block) + 1];
  return next?.kind === 'recovery' ? next : null;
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
  // Isolated left-to-right, so a range reads fast–slow ("3:16–3:26") inside Hebrew text too.
  const span = (from: number, to: number) => `⁦${Math.round(from) === Math.round(to) ? show(from) : `${show(from)}–${show(to)}`}⁩`;
  if (block.oneSided) return t('Target {value}', { value: `⁦${show(low)}+⁩` });
  const target = hr ? t('Target HR {value}', { value: span(low, high) }) : t('Target {value}', { value: span(low, high) });
  const widened = Math.round(range.low) !== Math.round(low) || Math.round(range.high) !== Math.round(high);
  return widened ? `${target} · ${t('range {value}', { value: span(range.low, range.high) })}` : target;
}

/** A lap inside an open segment: "Km 2", or its length ("500 m") when it is the short remainder at the end. */
export function lapLabel(index: number, distanceMeters: number): string {
  return distanceMeters >= 950 ? t('Km {number}', { number: index }) : t('{value} m', { value: Math.round(distanceMeters / 10) * 10 });
}

/** A ladder row: one segment, or a set pass that opens to its segments. */
export type LadderItem =
  | { kind: 'single'; key: string; block: StepBlock }
  | { kind: 'set'; key: string; blocks: StepBlock[] };

/** A segment of 100 m or less: strides. */
export const isStride = (block: StepBlock) => finite(block.plannedDistanceKm) && block.plannedDistanceKm > 0 && block.plannedDistanceKm <= 0.1;

/**
 * The ladder rows (sketch approved 2026-10-21): each pass of a repeat with two or more work steps ("10 × (2′+1′+1′+1′)")
 * is one row that opens to its steps. A plain repeat (10 × 400 m with rests) keeps a row per rep. Strides never
 * appear in the segments (owner's rule, 2026-10-31): they are judged on completion only and would only add noise.
 */
export function ladderItems(blocks: ReadonlyArray<StepBlock>): LadderItem[] {
  const ladder = blocks.filter((block) => !isStride(block));
  const items: LadderItem[] = [];
  const passKey = (block: StepBlock) => (block.repeat ? `${block.repeat.parentStepIndex}:${block.repeat.iteration}` : null);
  for (let index = 0; index < ladder.length;) {
    const block = ladder[index];
    const pass = passKey(block);
    let end = index + 1;
    while (pass != null && end < ladder.length && passKey(ladder[end]) === pass) end += 1;
    if (end - index >= 2) {
      items.push({ kind: 'set', key: `set-${pass}`, blocks: ladder.slice(index, end) });
      index = end;
      continue;
    }
    items.push({ kind: 'single', key: block.key, block });
    index += 1;
  }
  return items;
}

/** A group's planned length: "5m" when its steps are timed, "1.2 km" by distance, '' when they mix. */
export function setLengthLabel(blocks: ReadonlyArray<StepBlock>): string {
  if (blocks.every((block) => finite(block.plannedDistanceKm) && block.plannedDistanceKm > 0)) {
    return plannedLengthLabel({ plannedDistanceKm: blocks.reduce((sum, block) => sum + (block.plannedDistanceKm ?? 0), 0), splitLabel: '' });
  }
  if (blocks.every((block) => finite(block.plannedTimeSeconds) && block.plannedTimeSeconds > 0)) {
    const seconds = Math.round(blocks.reduce((sum, block) => sum + (block.plannedTimeSeconds ?? 0), 0));
    return formatDurationUnits(seconds);
  }
  return '';
}

/** The steps of a set under its length: "2+1+1+1" when all are whole minutes, else "400 m + 200 m". */
export function setPartsLabel(blocks: ReadonlyArray<StepBlock>): string {
  const timed = blocks.every((block) => !(finite(block.plannedDistanceKm) && block.plannedDistanceKm > 0)
    && finite(block.plannedTimeSeconds) && block.plannedTimeSeconds > 0 && Math.round(block.plannedTimeSeconds) % 60 === 0);
  return timed
    ? blocks.map((block) => Math.round(block.plannedTimeSeconds ?? 0) / 60).join('+')
    : blocks.map(plannedLengthLabel).join(' + ');
}

/** A group row's pace (total time over total distance) and heart rate (weighted by time); null when unknown. */
export function setStats(blocks: ReadonlyArray<StepBlock>, hrOf: (block: StepBlock) => number | null): { paceSeconds: number | null; hr: number | null } {
  const run = blocks.filter((block) => block.status !== 'not_run' && finite(block.actualDistanceKm) && block.actualDistanceKm > 0 && finite(block.actualTimeSeconds));
  const meters = run.reduce((sum, block) => sum + paceMeters(block), 0);
  const seconds = run.reduce((sum, block) => sum + (block.actualTimeSeconds ?? 0), 0);
  const withHr = run.filter((block) => finite(hrOf(block)));
  const hrSeconds = withHr.reduce((sum, block) => sum + (block.actualTimeSeconds ?? 0), 0);
  return {
    paceSeconds: meters > 0 && seconds > 0 ? seconds / (meters / 1000) : null,
    hr: hrSeconds > 0 ? Math.round(withHr.reduce((sum, block) => sum + (hrOf(block) ?? 0) * (block.actualTimeSeconds ?? 0), 0) / hrSeconds) : null,
  };
}

/** "10 × 5 min" for the summary when every set row has the same length; '' otherwise. */
export function setsName(items: ReadonlyArray<LadderItem>): string {
  const sets = items.filter((item) => item.kind === 'set');
  if (sets.length < 2 || sets.length !== items.length) return '';
  const lengths = new Set(sets.map((item) => setLengthLabel(item.blocks)));
  const [length] = [...lengths];
  return lengths.size === 1 && length ? `${sets.length} × ${length}` : '';
}

/**
 * The lead of the summary line, kept in its own order inside a Hebrew line. A lead with a Latin unit ("5 × 5m", "90s")
 * otherwise takes the next number into its run: "5 × 5m · 3.75 ק"מ" was drawn as "5 × 3.75 · 5m" (owner 2026-12-15).
 */
export function summaryLead(lead: string | null): string | null {
  return lead && /[A-Za-z]/.test(lead) ? ltr(lead) : lead;
}

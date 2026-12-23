// The columns of the "plan vs execution" chart (sketch NofhsvHV… approved 2026-11-07): one column per km of a long
// segment, one per rep of a short set. A group is what pops forward together on a tap:
//  - reps under 2 km are one column each and the whole set pops, recoveries included;
//  - a rep of 2 km or more is a group of its own, a column per km; the recovery after it stands alone as one column;
//  - warm-up, cool-down and strides are groups behind the view filters (default: main segment only).
// Pure functions, so every workout shape can be tested without a browser.
import type { WorkoutStreamPointDto, WorkoutStreamZoneBoundDto } from '../../../api/contracts.ts';
import { blockDirection, type StepBlock } from '../../../utils/plannedVsActualSummary.ts';
import type { PlanStepSpan } from '../../../utils/planOverlay.ts';
import { lapSegmentKms, paceClock, segmentStreamStats, splitSegmentKms, type SegmentKm, type SegmentStreamStats } from '../../../utils/workoutReview.ts';
import { t } from '../../../i18n/i18n.ts';
import { acceptedRange, isStride, lapLabel, plannedLengthLabel, valueTone } from './segment-ladder.ts';

/** A rep of this length or more splits into km columns and pops alone; a shorter one is a single column of its set. */
export const SET_REP_MAX_KM = 2;

export type ColumnTone = 'good' | 'fast' | 'slow' | 'partial' | 'bad' | null;

export type ChartColumn = {
  key: string;
  block: StepBlock;
  /** 1-based km inside the block; null when the column is the whole block. */
  km: number | null;
  paceSeconds: number | null;
  distanceKm: number | null;
  timeSeconds: number | null;
  avgHr: number | null;
  maxHr: number | null;
  cadence: number | null;
  zone: number | null;
  /** A recovery: no verdict, never counted in the numbers of its set. */
  rest: boolean;
  /** Not run: drawn as an empty outline at the planned height. */
  ghost: boolean;
  /** Result colour; null when the column has no verdict (warm-up, recovery, strides). */
  tone: ColumnTone;
  /** Seconds (or bpm) outside the range, signed; null without a verdict. */
  deviation: number | null;
  /** The number on the column, the mark under it ("+6″", "✓", "דולג"). */
  text: string;
  mark: string;
  /** Under the column when it has room, and when it is narrow. */
  label: string;
  short: string;
  /** Relative width. */
  weight: number;
  /** The middle of a two-sided pace target; null otherwise. */
  targetPace: number | null;
  /** Height share (0–1) on charts without a pace axis. */
  plainShare: number;
  /** A km run after the block's planned length ended: drawn faded, under its own "+1 km beyond the plan" band. */
  over: boolean;
};

export type ChartGroupKind = 'warmup' | 'cooldown' | 'main' | 'set' | 'rest' | 'strides';

export type ChartGroup = {
  key: string;
  kind: ChartGroupKind;
  /** The band under the columns: "6×800m", "4K", "Warm-up". */
  name: string;
  blocks: StepBlock[];
  columns: ChartColumn[];
  /** The view filter that hides this group; null when it always shows. */
  filter: 'warm' | 'strides' | null;
};

export type ChartAxis = { fast: number; slow: number; ticks: number[] };

export type ChartView = { warm: boolean; strides: boolean; color: 'result' | 'type' };

export const DEFAULT_CHART_VIEW: ChartView = { warm: false, strides: false, color: 'result' };

const VIEW_KEY = 'runningapp.review.planChart';

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: number | null | undefined): value is number => finite(value) && value > 0;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The view this user last chose on this device. Storage can throw or be missing. */
export function readChartView(storage: Pick<Storage, 'getItem'> | null | undefined = safeStorage()): ChartView {
  try {
    const saved = JSON.parse(storage?.getItem(VIEW_KEY) ?? 'null') as Partial<ChartView> | null;
    if (!saved) return DEFAULT_CHART_VIEW;
    return { warm: saved.warm === true, strides: saved.strides === true, color: saved.color === 'type' ? 'type' : 'result' };
  } catch {
    return DEFAULT_CHART_VIEW;
  }
}

export function saveChartView(view: ChartView, storage: Pick<Storage, 'setItem'> | null | undefined = safeStorage()): void {
  try { storage?.setItem(VIEW_KEY, JSON.stringify(view)); } catch { /* private window: the choice lasts this visit */ }
}

function safeStorage(): Storage | null {
  try { return (globalThis as { localStorage?: Storage }).localStorage ?? null; } catch { return null; }
}

/** Height share of a block on a chart without a pace axis: the Home wave proportions, moved by a heart-rate deviation. */
export function plainHeightShare(block: Pick<StepBlock, 'kind' | 'oneSided' | 'status' | 'deviation' | 'targetUnit'>): number {
  const plan = block.kind === 'recovery' ? 0.18 : block.kind === 'work' && !block.oneSided ? 1 : 0.4;
  if (block.deviation == null || block.targetUnit == null) return plan * 0.7;
  const seconds = clamp(block.deviation, -15, 15);
  return clamp(plan * 0.7 + (block.targetUnit === 'pace' ? -seconds : seconds) * 0.023, 0.06, 1);
}

/** The result of a whole block: the server's verdict, for work steps only. */
function blockTone(block: StepBlock): ColumnTone {
  if (block.status === 'not_run') return 'bad';
  if (block.kind !== 'work') return null;
  if (block.status === 'in_range') return 'good';
  const direction = blockDirection(block);
  if (direction) return direction;
  return block.status === 'slight' || block.status === 'big' ? 'partial' : null;
}

function deviationMark(deviation: number | null, tone: ColumnTone, unit: string): string {
  if (tone === 'good') return '✓';
  if (deviation == null) return '';
  const rounded = Math.round(deviation);
  if (rounded === 0) return '';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}${unit}`;
}

/** The mark under a block's number: "דולג" / "חלקי" for a step done in part, else its deviation. */
export function blockColumnMark(block: StepBlock): string {
  if (block.status === 'not_run') return '';
  if (block.partial) return block.endedByLap ? t('Skipped') : t('Partial');
  if (block.kind !== 'work') return '';
  return deviationMark(block.deviation, blockTone(block), block.targetUnit === 'pace' ? '″' : '');
}

function targetPaceOf(block: StepBlock): number | null {
  if (block.kind !== 'work' || block.oneSided || block.targetUnit !== 'pace' || isStride(block)) return null;
  const targets = [block.targetFast, block.targetSlow].filter(positive);
  return targets.length > 0 ? targets.reduce((sum, value) => sum + value, 0) / targets.length : null;
}

/**
 * How far a value missed the target, signed; 0 inside the accepted range, null without a target. Measured from the
 * target the panel shows (as the server measures a whole step), not from the range widened by the tolerance: a km at
 * 5:04 against a target of 5:12 is 8 s fast, not 3 (owner 2026-11-14). Whole numbers, so it adds up with the paces shown.
 */
export function valueDeviation(value: number | null | undefined, block: StepBlock): number | null {
  const range = acceptedRange(block);
  if (!range || !finite(value) || !finite(block.targetFast) || !finite(block.targetSlow)) return null;
  if (value >= range.low && value <= range.high) return 0;
  if (value < range.low) return Math.round(value) - Math.round(Math.min(block.targetFast, block.targetSlow));
  // An easy, one-sided target has no slow side of its own: past the accepted range counts from that range.
  return Math.round(value) - Math.round(block.oneSided ? range.high : Math.max(block.targetFast, block.targetSlow));
}

function columnText(pace: number | null, hr: number | null): string {
  if (positive(pace)) return paceClock(pace);
  return hr != null ? String(hr) : '';
}

function blockColumn(block: StepBlock, stats: SegmentStreamStats, label: string, short: string, rest: boolean, stride: boolean): ChartColumn {
  const notRun = block.status === 'not_run';
  const distanceKm = notRun ? null : block.actualDistanceKm;
  const avgHr = stats.avgHr ?? (block.avgHr != null ? Math.round(block.avgHr) : null);
  const judged = !rest && !stride;
  return {
    key: block.key,
    block,
    km: null,
    paceSeconds: notRun ? null : block.actualPaceSeconds,
    distanceKm,
    timeSeconds: notRun ? null : block.actualTimeSeconds,
    avgHr: notRun ? null : avgHr,
    maxHr: stats.maxHr,
    cadence: stats.cadence,
    zone: stats.zone,
    rest,
    ghost: notRun,
    tone: judged || notRun ? blockTone(block) : null,
    deviation: judged ? block.deviation : null,
    text: notRun ? '✕' : columnText(block.actualPaceSeconds, avgHr),
    mark: judged ? blockColumnMark(block) : '',
    label,
    short,
    weight: rest ? 0.42 : stride ? 0.3 : clamp(distanceKm ?? block.plannedDistanceKm ?? 1, 0.45, 1),
    targetPace: stride ? null : targetPaceOf(block),
    plainShare: plainHeightShare(block),
    over: false,
  };
}

function kmColumn(block: StepBlock, row: SegmentKm, stats: SegmentStreamStats, over = false): ChartColumn {
  const judged = block.kind === 'work';
  const value = block.targetUnit === 'hr' ? row.avgHr ?? stats.avgHr : row.paceSeconds;
  const verdict = judged ? valueTone(value, block) : null;
  const deviation = verdict ? valueDeviation(value, block) : null;
  const meters = row.distanceMeters;
  const avgHr = row.avgHr ?? stats.avgHr;
  return {
    key: `${block.key}-${row.key}`,
    block,
    km: row.index,
    paceSeconds: row.paceSeconds,
    distanceKm: meters / 1000,
    timeSeconds: row.timeSeconds,
    avgHr,
    maxHr: stats.maxHr,
    cadence: stats.cadence,
    zone: stats.zone,
    rest: false,
    ghost: false,
    tone: verdict,
    deviation,
    text: columnText(row.paceSeconds, avgHr),
    mark: deviationMark(deviation, verdict, block.targetUnit === 'pace' ? '″' : ''),
    label: lapLabel(row.index, meters),
    // A narrow column has room for a digit only: the km number, also on the short last km. Its meters would read as
    // a bare 670 under a row of 1, 2, 3; `label` and the panel carry them with their unit.
    short: String(row.index),
    weight: clamp(meters / 1000, 0.45, 1),
    targetPace: targetPaceOf(block),
    plainShare: plainHeightShare(block),
    over,
  };
}

/** Less than this past the plan is GPS noise or the step to the stop button, not running more. */
const MIN_OVER_METERS = 100;
const MIN_OVER_SECONDS = 30;

/**
 * Which km columns were run after the block's planned length: those that start at or past its end. A one-step
 * workout keeps every lap in its step, so a 14 km plan run to 15 km has 15 km columns and nothing else says the
 * last one was extra (owner 2026-12-23). Below a short margin nothing is marked.
 */
export function overPlanFlags(block: Pick<StepBlock, 'plannedDistanceKm' | 'plannedTimeSeconds'>, rows: ReadonlyArray<Pick<SegmentKm, 'distanceMeters' | 'timeSeconds'>>): boolean[] {
  const byDistance = positive(block.plannedDistanceKm);
  const plan = byDistance ? block.plannedDistanceKm! * 1000 : positive(block.plannedTimeSeconds) ? block.plannedTimeSeconds! : null;
  if (plan == null) return rows.map(() => false);
  let start = 0;
  const flags = rows.map((row) => {
    const over = start >= plan - 1;
    start += byDistance ? row.distanceMeters : row.timeSeconds;
    return over;
  });
  const extra = rows.reduce((sum, row, index) => sum + (flags[index] ? (byDistance ? row.distanceMeters : row.timeSeconds) : 0), 0);
  return extra >= (byDistance ? MIN_OVER_METERS : MIN_OVER_SECONDS) ? flags : rows.map(() => false);
}

/** The band of the km run past the plan: "+1 km beyond the plan", or "+1 km" where it has no room. */
export function overPlanLabel(columns: ReadonlyArray<Pick<ChartColumn, 'over' | 'distanceKm' | 'timeSeconds' | 'block'>>, short: boolean): string {
  const over = columns.filter((column) => column.over);
  if (over.length === 0) return '';
  const byDistance = positive(over[0].block.plannedDistanceKm);
  let amount: string;
  if (byDistance) {
    const km = over.reduce((sum, column) => sum + (column.distanceKm ?? 0), 0);
    amount = km < 1 ? t('{value} m', { value: Math.round(km * 100) * 10 }) : t('{value} km', { value: String(Math.round(km * 10) / 10) });
  } else {
    const seconds = Math.round(over.reduce((sum, column) => sum + (column.timeSeconds ?? 0), 0) / 60) * 60;
    amount = `‎+${Math.max(1, seconds / 60)}m`;
  }
  // A left-to-right mark before the "+": it keeps the plus before its number in a right-to-left SVG text, where
  // isolates (U+2066) did not hold in Chrome or WebKit and drew "1+".
  const sized = byDistance ? amount.replace(/^(\d[\d.]*)/, '‎+$1') : amount;
  return short ? sized : t('{amount} beyond the plan', { amount: sized });
}

/** "800m", "4K", "1.5K", "90s", "3m": a block's length as workout codes write it. */
export function repLengthCode(block: Pick<StepBlock, 'plannedDistanceKm' | 'plannedTimeSeconds'>): string {
  if (positive(block.plannedDistanceKm)) {
    return block.plannedDistanceKm >= 1 ? `${Math.round(block.plannedDistanceKm * 100) / 100}K` : `${Math.round(block.plannedDistanceKm * 1000)}m`;
  }
  if (positive(block.plannedTimeSeconds)) {
    const seconds = Math.round(block.plannedTimeSeconds);
    return seconds % 60 === 0 ? `${seconds / 60}m` : `${seconds}s`;
  }
  return '';
}

/** The set's band: "6×800m"; "Main segment" when its reps differ. */
function setName(reps: ReadonlyArray<StepBlock>): string {
  const lengths = new Set(reps.map(repLengthCode));
  const [length] = [...lengths];
  return lengths.size === 1 && length ? `${reps.length}×${length}` : t('Main segment');
}

const repLength = (block: StepBlock) => block.plannedDistanceKm ?? block.actualDistanceKm ?? 0;
const isShortRep = (block: StepBlock) => block.kind === 'work' && repLength(block) < SET_REP_MAX_KM;

function workName(block: StepBlock): string {
  if (block.repNumber == null || block.oneSided) return t('Main segment');
  return block.workLabel === 'segment' ? t('Segment {number}', { number: block.repNumber }) : t('Rep {number}', { number: block.repNumber });
}

export function buildChartGroups(
  blocks: ReadonlyArray<StepBlock>,
  spans?: ReadonlyArray<PlanStepSpan>,
  points?: ReadonlyArray<WorkoutStreamPointDto>,
  zones?: ReadonlyArray<WorkoutStreamZoneBoundDto> | null,
): ChartGroup[] {
  const stream = points ?? [];
  const spanOf = (block: StepBlock) => spans?.find((span) => span.stepIndex === block.stepIndex);
  const statsOf = (block: StepBlock) => segmentStreamStats(stream, spanOf(block), zones);

  const kmColumns = (block: StepBlock): ChartColumn[] | null => {
    if (block.status === 'not_run') return null;
    const span = spanOf(block);
    const rows = lapSegmentKms(block.laps) ?? (span ? splitSegmentKms(stream, span) : []);
    if (rows.length < 2) return null;
    let start = span?.startMeters ?? 0;
    const over = block.kind === 'work' ? overPlanFlags(block, rows) : rows.map(() => false);
    return rows.map((row, index) => {
      const window = span ? { startMeters: start, endMeters: start + row.distanceMeters } : null;
      start += row.distanceMeters;
      return kmColumn(block, row, segmentStreamStats(stream, window, zones), over[index]);
    });
  };

  const single = (block: StepBlock, kind: ChartGroupKind, name: string, label: string): ChartGroup => ({
    key: block.key, kind, name, blocks: [block], filter: null,
    columns: kmColumns(block) ?? [blockColumn(block, statsOf(block), label, label, false, false)],
  });
  const rest = (block: StepBlock): ChartGroup => ({
    key: block.key, kind: 'rest', name: repLengthCode(block), blocks: [block], filter: null,
    columns: [blockColumn(block, statsOf(block), t('Recovery'), '', true, false)],
  });

  const groups: ChartGroup[] = [];
  let run: StepBlock[] = [];
  const flushRun = () => {
    const trailing: StepBlock[] = [];
    while (run.length > 0 && run[run.length - 1].kind === 'recovery') trailing.unshift(run.pop() as StepBlock);
    const reps = run.filter((block) => block.kind === 'work');
    if (reps.length >= 2) {
      let number = 0;
      groups.push({
        key: `set-${run[0].key}`, kind: 'set', name: setName(reps), blocks: run, filter: null,
        columns: run.map((block) => {
          if (block.kind === 'recovery') return blockColumn(block, statsOf(block), t('Recovery'), '', true, false);
          number += 1;
          return blockColumn(block, statsOf(block), workName(block), String(number), false, false);
        }),
      });
    } else if (reps.length === 1) {
      groups.push({ ...single(reps[0], 'main', repLengthCode(reps[0]) || workName(reps[0]), workName(reps[0])) });
    }
    trailing.forEach((block) => groups.push(rest(block)));
    run = [];
  };

  const stridesParents = new Set(blocks.filter(isStride).map((block) => block.repeat?.parentStepIndex ?? null).filter((parent) => parent != null));
  let strides: ChartGroup | null = null;
  for (const block of blocks) {
    if (isStride(block)) {
      flushRun();
      if (!strides) {
        strides = { key: `strides-${block.key}`, kind: 'strides', name: t('Strides'), blocks: [], columns: [], filter: 'strides' };
        groups.push(strides);
      }
      strides.blocks.push(block);
      const number = strides.blocks.length;
      strides.columns.push(blockColumn(block, statsOf(block), String(number), String(number), false, true));
      continue;
    }
    // The jog between strides belongs to them and is not drawn.
    if (block.kind === 'recovery' && block.repeat && stridesParents.has(block.repeat.parentStepIndex)) continue;
    strides = null;
    if (block.kind === 'warmup' || block.kind === 'cooldown') {
      flushRun();
      const name = block.kind === 'warmup' ? t('Warm-up') : t('Cool-down');
      groups.push({ ...single(block, block.kind, name, name), filter: 'warm' });
    } else if (block.kind === 'recovery') {
      if (run.length > 0) run.push(block);
      else groups.push(rest(block));
    } else if (isShortRep(block)) {
      run.push(block);
    } else {
      flushRun();
      const label = workName(block);
      groups.push(single(block, 'main', repLengthCode(block) || label, label));
    }
  }
  flushRun();

  // A recovery counts as main only between two main parts; next to the warm-up or the strides it hides with them.
  const isMain = (group: ChartGroup | undefined) => group?.kind === 'main' || group?.kind === 'set';
  const hasMain = groups.some(isMain);
  groups.forEach((group, index) => {
    if (group.kind !== 'rest') return;
    const before = groups.slice(0, index).reverse().find((other) => other.kind !== 'rest');
    const after = groups.slice(index + 1).find((other) => other.kind !== 'rest');
    if (!isMain(before) || !isMain(after)) group.filter = 'warm';
  });
  // A workout with no main part has nothing to fall back on: everything stays in view.
  if (!hasMain) groups.forEach((group) => { group.filter = null; });
  return groups;
}

export function groupVisible(group: Pick<ChartGroup, 'filter'>, view: Pick<ChartView, 'warm' | 'strides'>): boolean {
  return group.filter === null || view[group.filter];
}

export type ChartStep = { group: number; column: number | null };

/**
 * The stops of the arrows, in running order: each segment as a whole, then each of its columns, then the next segment.
 * A segment of one column has nothing to open, and strides are judged as a whole, so those stop once.
 */
export function chartSteps(groups: ReadonlyArray<ChartGroup>, view: Pick<ChartView, 'warm' | 'strides'>): ChartStep[] {
  return groups.flatMap((group, index) => {
    if (!groupVisible(group, view)) return [];
    const whole: ChartStep = { group: index, column: null };
    if (group.columns.length < 2 || group.kind === 'strides') return [whole];
    return [whole, ...group.columns.map((_, column) => ({ group: index, column }))];
  });
}

/** The group the chart opens on: the first main part (a set or a judged segment), else the first group in view. */
export function defaultGroupIndex(groups: ReadonlyArray<ChartGroup>, view: Pick<ChartView, 'warm' | 'strides'>): number | null {
  const main = groups.findIndex((group) => (group.kind === 'main' || group.kind === 'set') && groupVisible(group, view));
  if (main >= 0) return main;
  const first = groups.findIndex((group) => groupVisible(group, view));
  return first >= 0 ? first : null;
}

const AXIS_TICK_STEP = 30;
/** A pace this many times slower than the run's middle pace is not running or walking: it stays off the axis. */
const AXIS_OUTLIER_FACTOR = 2.5;

/**
 * The pace axis of the columns. It reaches well below the slowest column, so a calm km is still a real column and the
 * differences at the top read as differences in height. The flat chart builds it from the groups it shows.
 */
export function buildChartAxis(groups: ReadonlyArray<ChartGroup>): ChartAxis | null {
  const paces: number[] = [];
  for (const group of groups) {
    if (group.kind === 'strides') continue;
    for (const column of group.columns) {
      if (column.rest) continue;
      if (positive(column.paceSeconds)) paces.push(column.paceSeconds);
      if (positive(column.targetPace)) paces.push(column.targetPace);
    }
  }
  if (paces.length === 0) return null;
  // A column that barely moved (a standing warm-up lap, a few metres of GPS) has a pace of hours per km. Left on the
  // axis it flattened every real column and piled dozens of tick labels into a grey smear (owner 2026-11-14): such a
  // pace is left out and its column sits at the floor.
  const sorted = [...paces].sort((left, right) => left - right);
  const cap = sorted[Math.floor((sorted.length - 1) / 2)] * AXIS_OUTLIER_FACTOR;
  const kept = sorted.filter((pace) => pace <= cap);
  const min = kept[0];
  const max = kept[kept.length - 1];
  const range = max - min;
  const fast = min - Math.max(8, range * 0.06);
  const slow = max + Math.max(75, range * 0.45);
  const ticksFor = (step: number) => {
    const ticks: number[] = [];
    for (let pace = Math.ceil((fast + 6) / step) * step; pace < slow - 12; pace += step) ticks.push(pace);
    return ticks;
  };
  // Never more than three labels, however wide the axis: the step doubles until they fit.
  let step = AXIS_TICK_STEP;
  while (ticksFor(step).length > 3) step *= 2;
  return { fast, slow, ticks: ticksFor(step) };
}

/** Height share of a pace on the axis: faster is taller; a slower recovery sits at the floor. */
export function paceShare(axis: ChartAxis, pace: number): number {
  return clamp((axis.slow - pace) / (axis.slow - axis.fast), 0.1, 1);
}

/** The numbers of a group without its recoveries: total time over total distance, HR weighted by time, the highest zone. */
export function groupSummary(columns: ReadonlyArray<ChartColumn>): { paceSeconds: number | null; distanceKm: number | null; timeSeconds: number | null; avgHr: number | null; maxHr: number | null; cadence: number | null; zone: number | null } {
  const run = columns.filter((column) => !column.rest && !column.ghost);
  const distanceKm = run.reduce((sum, column) => sum + (column.distanceKm ?? 0), 0);
  const timeSeconds = run.reduce((sum, column) => sum + (column.timeSeconds ?? 0), 0);
  const weighted = (of: (column: ChartColumn) => number | null) => {
    const known = run.filter((column) => finite(of(column)) && positive(column.timeSeconds));
    const seconds = known.reduce((sum, column) => sum + (column.timeSeconds as number), 0);
    return seconds > 0 ? Math.round(known.reduce((sum, column) => sum + (of(column) as number) * (column.timeSeconds as number), 0) / seconds) : null;
  };
  const maxes = run.map((column) => column.maxHr).filter(finite);
  const zoneList = run.map((column) => column.zone).filter(finite);
  return {
    paceSeconds: distanceKm > 0 && timeSeconds > 0 ? timeSeconds / distanceKm : null,
    distanceKm: distanceKm > 0 ? distanceKm : null,
    timeSeconds: timeSeconds > 0 ? timeSeconds : null,
    avgHr: weighted((column) => column.avgHr),
    maxHr: maxes.length > 0 ? Math.max(...maxes) : null,
    cadence: weighted((column) => column.cadence),
    zone: zoneList.length > 0 ? Math.max(...zoneList) : null,
  };
}

/** "4×100m": the planned strides. */
export function stridesLength(group: ChartGroup): string {
  const code = repLengthCode(group.blocks[0]);
  return code ? `${group.blocks.length}×${code}` : '';
}

/** A short planned length for a segment title: "4 ק"מ", not "4.0". */
export const segmentLength = (block: StepBlock): string => plannedLengthLabel(block).replace(/\.0+(?=\s)/, '');

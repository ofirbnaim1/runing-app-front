import type { WorkoutDetailsDto } from '../../api/contracts.ts';
import { ltr, t } from '../../i18n/i18n.ts';
import { formatDurationUnits } from '../../utils/formatters.ts';
import { buildStepBlocks, type StepBlock } from '../../utils/plannedVsActualSummary.ts';
import { indexComplianceSteps } from '../../utils/workoutCompliance.ts';
import { extraAfterWorkout, isStride, type ExtraRun, plannedLengthLabel, setLengthLabel, setStats, targetTip, wholeSummary } from '../workouts/review/segment-ladder.ts';
import { effortWord, feelInPlaceOfTarget, floatName } from '../workouts/review/segment-ladder-filters.ts';

// A workout already run, on the board (owner 2026-12-18, sketch RFbEXEGZ…): the assign flow's parts table with what
// was run in place of the target. A row per part in the workout's order: warm-up, strides, one amber row per step
// of the main set (its average over every round, opening to the rounds), the rest after it, cool-down. Then the main
// part and the whole workout apart. Columns: pace, time, km, heart rate.

export type PartValue = { pace: number | null; seconds: number | null; km: number | null; hr: number | null };
export type ActualPartItem = { key: string; label: string; value: PartValue };
export type ActualPartRow = {
  key: string;
  kind: 'warmup' | 'strides' | 'main' | 'rest' | 'cooldown';
  label: string;
  /** Under the label: the planned length ("3.5 ק"מ", "7×1m"), the feel ("בינוני") or the anchor ("@T"). */
  detail: string;
  value: PartValue;
  /** The app's hover bubble: the target and how far the average was from it. */
  tip: string;
  /** The rounds (main) or the sets (strides) the row opens to; empty when it is one step run once. */
  items: ActualPartItem[];
};
export type ActualParts = { rows: ActualPartRow[]; main: PartValue | null; whole: PartValue };

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
// 'none' is a step run with nothing to judge it on (by feel, completion only): it was run.
const ran = (block: StepBlock) => block.status !== 'not_run' && (finite(block.actualTimeSeconds) || finite(block.actualDistanceKm));

export function partValue(blocks: ReadonlyArray<StepBlock>): PartValue {
  const run = blocks.filter(ran);
  const km = run.reduce((sum, block) => sum + (finite(block.actualDistanceKm) && block.actualDistanceKm > 0 ? block.actualDistanceKm : 0), 0);
  const seconds = run.reduce((sum, block) => sum + (finite(block.actualTimeSeconds) && block.actualTimeSeconds > 0 ? block.actualTimeSeconds : 0), 0);
  const stats = setStats(run, (block) => (finite(block.avgHr) && block.avgHr > 0 ? block.avgHr : null));
  return { pace: stats.paceSeconds, seconds: seconds > 0 ? Math.round(seconds) : null, km: km > 0 ? km : null, hr: stats.hr };
}

/** "Faster than the target by 4s" for an average outside the target the athlete saw; '' inside it or with no target. */
function gapLine(block: StepBlock, pace: number | null): string {
  if (block.targetUnit !== 'pace' || !finite(pace) || !finite(block.targetFast) || !finite(block.targetSlow)) return '';
  const fast = Math.min(block.targetFast, block.targetSlow);
  const slow = Math.max(block.targetFast, block.targetSlow);
  if (pace < fast - 0.5) return t('Faster than the target by {seconds}s', { seconds: Math.round(fast - pace) });
  if (pace > slow + 0.5 && !block.oneSided) return t('Slower than the target by {seconds}s', { seconds: Math.round(pace - slow) });
  return '';
}

/** The feel a step is run at ("בינוני", "מהיר"), shown under its row; '' for a step with a pace anchor. */
function feelOf(block: StepBlock): string {
  return feelInPlaceOfTarget(block) ?? effortWord(block) ?? '';
}

/** A planned length as the workout code writes it: "2K", "1.5K", "800m", "2m", "90s"; '' when unknown. */
export function compactLength(block: Pick<StepBlock, 'plannedDistanceKm' | 'plannedTimeSeconds'>): string {
  const km = block.plannedDistanceKm;
  if (finite(km) && km > 0) return km >= 1 ? `${Math.round(km * 100) / 100}K` : `${Math.round(km * 1000)}m`;
  const seconds = block.plannedTimeSeconds;
  return finite(seconds) && seconds > 0 ? formatDurationUnits(seconds) : '';
}

/** "7×2m", "6×800m@T": reps×extent@anchor as one left-to-right run (an effort word is not an anchor). */
function extentOf(block: StepBlock, count: number, withAnchor: boolean): string {
  const length = compactLength(block) || plannedLengthLabel(block);
  const anchor = withAnchor && block.targetLabel && !effortWord(block) ? `@${block.targetLabel}` : '';
  return ltr(`${count > 1 ? `${count}×` : ''}${length}${anchor}`);
}

/** The planned length of several steps together (a warm-up of two steps), in the same short form. */
function totalLength(blocks: ReadonlyArray<StepBlock>): string {
  const km = blocks.reduce((sum, block) => sum + (finite(block.plannedDistanceKm) ? block.plannedDistanceKm : 0), 0);
  if (blocks.every((block) => finite(block.plannedDistanceKm) && block.plannedDistanceKm > 0)) return ltr(compactLength({ plannedDistanceKm: km, plannedTimeSeconds: null }));
  const length = setLengthLabel(blocks);
  return length ? ltr(length) : '';
}

/**
 * The planned step each block runs: the server lists every pass of a repeat with its own step index, so a step inside
 * a repeat is known by the repeat and its place in the pass ("the second minute of every round").
 */
function slotsOf(blocks: ReadonlyArray<StepBlock>): Map<StepBlock, string> {
  const slots = new Map<StepBlock, string>();
  const places = new Map<string, number>();
  blocks.forEach((block) => {
    if (!block.repeat) { slots.set(block, `s${block.stepIndex}`); return; }
    const pass = `${block.repeat.parentStepIndex}:${block.repeat.iteration}`;
    const place = places.get(pass) ?? 0;
    places.set(pass, place + 1);
    slots.set(block, `r${block.repeat.parentStepIndex}:${place}`);
  });
  return slots;
}

const bySlot = (blocks: ReadonlyArray<StepBlock>, slots: ReadonlyMap<StepBlock, string>) => {
  const groups = new Map<string, StepBlock[]>();
  blocks.forEach((block) => {
    const slot = slots.get(block) ?? `s${block.stepIndex}`;
    groups.set(slot, [...(groups.get(slot) ?? []), block]);
  });
  return [...groups.values()];
};

type Session = { totalDistanceKm?: number | null; totalTimeSeconds?: number | null; avgHr?: number | null };

export function actualParts(
  details: Pick<WorkoutDetailsDto, 'plannedVsActual' | 'compliance'> & Session | null | undefined,
): ActualParts | null {
  const groups = (details?.plannedVsActual?.groups ?? []).filter((group) => Boolean(
    group.hasActualData || group.plannedDistanceKm > 0 || group.plannedTimeSeconds > 0 || group.plannedNotes?.trim(),
  ));
  if (groups.length === 0 || !groups.some((group) => group.hasActualData)) return null;
  const blocks = buildStepBlocks(groups, indexComplianceSteps(details?.compliance?.steps));
  return partsFromBlocks(blocks, extraAfterWorkout(details?.plannedVsActual), details ?? {});
}

/** The parts of a run from its step blocks; the whole workout from the activity's own totals (`session`). */
export function partsFromBlocks(blocks: ReadonlyArray<StepBlock>, extra: ExtraRun | null, session: Session): ActualParts {
  const rows: Array<ActualPartRow & { order: number }> = [];
  const slots = slotsOf(blocks);

  const ends = (kind: 'warmup' | 'cooldown') => {
    const list = blocks.filter((block) => block.kind === kind);
    if (list.length === 0) return;
    const length = totalLength(list);
    rows.push({ key: kind, kind, order: list[0].stepIndex, label: t(kind === 'warmup' ? 'Warm-up' : 'Cool-down'), detail: length, value: partValue(list), tip: '', items: [] });
  };
  ends('warmup');

  // Strides: one row per set of them, opening to each one (they are completion only: never amber).
  const strides = blocks.filter((block) => isStride(block) && block.kind === 'work');
  bySlot(strides, slots).forEach((list) => {
    const done = list.filter(ran).length;
    const length = plannedLengthLabel(list[0]);
    rows.push({
      key: `strides-${list[0].stepIndex}`,
      kind: 'strides',
      order: list[0].stepIndex,
      label: t('Strides'),
      detail: ltr(`${done < list.length ? `${done}/${list.length}` : list.length}×${compactLength(list[0]) || length}`),
      value: partValue(list),
      tip: '',
      items: list.map((block, index) => ({ key: block.key, label: t('Set {n}', { n: index + 1 }), value: partValue([block]) })),
    });
  });
  // The jog between strides belongs to them, not to the main set: a rest in their repeat, or right after one.
  const strideRepeats = new Set(strides.flatMap((block) => (block.repeat ? [block.repeat.parentStepIndex] : [])));
  const strideRests = new Set(blocks.filter((block, index) => block.kind === 'recovery' && (
    (block.repeat && strideRepeats.has(block.repeat.parentStepIndex)) || (!block.repeat && blocks[index - 1] && isStride(blocks[index - 1]))
  )));

  const work = blocks.filter((block) => block.kind === 'work' && !isStride(block));
  bySlot(work, slots).forEach((list) => {
    const value = partValue(list);
    const first = list[0];
    const tip = [targetTip(first), gapLine(first, value.pace)].filter(Boolean).join(' · ');
    rows.push({
      key: `main-${first.stepIndex}`,
      kind: 'main',
      order: first.stepIndex,
      label: extentOf(first, list.length, true),
      detail: feelOf(first),
      value,
      tip,
      items: list.length > 1 ? list.map((block, index) => ({ key: block.key, label: t('Round {n}', { n: index + 1 }), value: partValue([block]) })) : [],
    });
  });
  const rests = blocks.filter((block) => block.kind === 'recovery' && !strideRests.has(block));
  bySlot(rests, slots).forEach((list) => {
    const first = list[0];
    rows.push({
      key: `rest-${first.stepIndex}`,
      kind: 'rest',
      order: first.stepIndex,
      label: first.floatFeel ? floatName(first.floatFeel) : t('Rest'),
      detail: extentOf(first, list.length, false),
      value: partValue(list),
      tip: '',
      items: [],
    });
  });
  ends('cooldown');

  const hasMain = work.length > 0;
  const onlyMain = hasMain && rows.every((row) => row.kind === 'main');

  const fallback = wholeSummary(blocks, extra);
  const laps = partValue(blocks.filter((block) => block.status !== 'not_run'));
  // The whole workout as the watch sums the activity (its session), the laps only when it has no total.
  const km = finite(session.totalDistanceKm) && session.totalDistanceKm > 0 ? session.totalDistanceKm : fallback.distanceKm;
  const seconds = finite(session.totalTimeSeconds) && session.totalTimeSeconds > 0 ? session.totalTimeSeconds : fallback.timeSeconds;
  return {
    rows: rows.sort((left, right) => left.order - right.order).map(({ order: _order, ...row }) => row),
    main: hasMain && !onlyMain ? partValue(work) : null,
    whole: {
      km: km ?? null,
      seconds: seconds != null ? Math.round(seconds) : null,
      pace: km && seconds ? seconds / km : null,
      hr: finite(session.avgHr) && session.avgHr > 0 ? Math.round(session.avgHr) : laps.hr,
    },
  };
}

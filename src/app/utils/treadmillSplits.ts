import type { ManualSplitsDto, SaveManualSplitsRequestDto, WorkoutLapDto, WorkoutStreamDto } from '../api/contracts.ts';
import { t } from '../i18n/i18n.ts';
import { lapSeconds } from './lapTime.ts';
import type { StepBlock } from './plannedVsActualSummary.ts';

// Treadmill paces typed by the athlete (owner 2026-12-09, sketch v2 approved): on a treadmill run the watch guesses the
// distance from the wrist, so the athlete types what the treadmill showed, per segment or as one total. A segment's
// speed spreads over its laps (distance = speed × lap time). Saved paces are the real numbers: the server re-judges the
// score, weekly km and lists on them (phase 2); "back to the watch data" restores the watch's.

/** The server refuses a lap shorter than this, or slower/faster than the speed bounds below. */
export const MIN_LAP_SECONDS = 15;
export const MIN_SPEED_KMH = 3;
export const MAX_SPEED_KMH = 30;
const MIN_PACE_SECONDS = 120;
const MAX_PACE_SECONDS = 1200;
/** A rep within this many seconds of its target reads "on target" (sketch tolerance). */
const GAP_TOLERANCE_SECONDS = 5;
/** An empty row's first +/− step starts a little faster than the watch: treadmills read faster than wrists. */
const FIRST_STEP_FACTOR = 1.08;

export type SpeedUnit = 'kmh' | 'pace';

export type TreadmillLap = { lapIndex: number; seconds: number; watchKm: number };

export type TreadmillSegment = {
  key: string;
  name: string;
  laps: TreadmillLap[];
  seconds: number;
  watchKm: number;
  /** A rep's pace target (s/km, fast and slow bounds); only reps get a judgement. */
  target: { fast: number; slow: number } | null;
  isRep: boolean;
  /** The speed already saved for this segment, when every lap of it is saved. */
  savedSpeed: number | null;
};

export type TreadmillGroup = { key: string; title: string; optional: boolean; segments: TreadmillSegment[] };

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** The watch's distance of a lap: the saved original when the treadmill one is shown. */
export function watchKmOf(lap: Pick<WorkoutLapDto, 'lapIndex' | 'distanceKm'>, manual: ManualSplitsDto | null | undefined): number {
  const saved = manual?.laps.find((entry) => entry.lapIndex === lap.lapIndex);
  return saved ? saved.watchDistanceKm : lap.distanceKm;
}

function segmentOf(key: string, name: string, laps: ReadonlyArray<WorkoutLapDto>, manual: ManualSplitsDto | null | undefined, target: TreadmillSegment['target'], isRep: boolean): TreadmillSegment | null {
  const kept = laps.filter((lap) => lapSeconds(lap) >= MIN_LAP_SECONDS).map((lap) => ({ lapIndex: lap.lapIndex, seconds: lapSeconds(lap), watchKm: watchKmOf(lap, manual) }));
  if (kept.length === 0) return null;
  const seconds = kept.reduce((sum, lap) => sum + lap.seconds, 0);
  const watchKm = kept.reduce((sum, lap) => sum + lap.watchKm, 0);
  const saved = kept.map((lap) => manual?.laps.find((entry) => entry.lapIndex === lap.lapIndex));
  const savedSpeed = saved.every((entry) => entry != null)
    ? round(saved.reduce((sum, entry) => sum + entry!.distanceKm, 0) / (seconds / 3600), 1)
    : null;
  return { key, name, laps: kept, seconds, watchKm, target, isRep, savedSpeed };
}

const strideLike = (block: StepBlock) => finite(block.plannedDistanceKm) && block.plannedDistanceKm > 0 && block.plannedDistanceKm <= 0.1;

/**
 * The editor's groups, in the order the workout runs: warm-up, Strides, each main block, the recoveries (folded,
 * optional), cool-down. A run without a plan lists its laps. Segments under 15 s are left out: they can't be edited.
 */
export function treadmillGroups(
  blocks: ReadonlyArray<StepBlock> | null | undefined,
  laps: ReadonlyArray<WorkoutLapDto>,
  manual: ManualSplitsDto | null | undefined,
  mainTitle: (count: number, block: StepBlock) => string,
): TreadmillGroup[] {
  const ordered = [...(blocks ?? [])].filter((block) => (block.laps?.length ?? 0) > 0).sort((a, b) => a.stepIndex - b.stepIndex);
  if (ordered.length === 0) {
    const segments = [...laps].sort((a, b) => a.lapIndex - b.lapIndex)
      .map((lap, index) => segmentOf(`lap-${lap.lapIndex}`, t('Lap {n}', { n: index + 1 }), [lap], manual, null, false))
      .filter((segment): segment is TreadmillSegment => segment != null);
    return segments.length > 0 ? [{ key: 'laps', title: t('Laps'), optional: false, segments }] : [];
  }

  const warmup: TreadmillSegment[] = [];
  const strides: TreadmillSegment[] = [];
  const recoveries: TreadmillSegment[] = [];
  const cooldown: TreadmillSegment[] = [];
  const mains: Array<{ key: string; first: StepBlock; count: number; segments: TreadmillSegment[] }> = [];
  let lastRep: number | null = null;
  let previous: StepBlock | null = null;
  for (const block of ordered) {
    const lapsOf = block.laps ?? [];
    if (block.kind === 'warmup') {
      const segment = segmentOf(block.key, t('Warm-up'), lapsOf, manual, null, false);
      if (segment) warmup.push(segment);
    } else if (block.kind === 'cooldown') {
      const segment = segmentOf(block.key, t('Cool-down'), lapsOf, manual, null, false);
      if (segment) cooldown.push(segment);
    } else if (strideLike(block)) {
      const segment = segmentOf(block.key, `Strides ${strides.length + 1}`, lapsOf, manual, null, false);
      if (segment) strides.push(segment);
    } else if (block.kind === 'work') {
      const rep = block.repNumber ?? (lastRep ?? 0) + 1;
      lastRep = rep;
      const target = block.targetUnit === 'pace' && finite(block.targetFast) && finite(block.targetSlow)
        ? { fast: Math.min(block.targetFast, block.targetSlow), slow: Math.max(block.targetFast, block.targetSlow) }
        : null;
      const segment = segmentOf(block.key, t('Rep {n}', { n: rep }), lapsOf, manual, target, true);
      const groupKey = block.repeat ? `main-${block.repeat.parentStepIndex}` : `main-${block.stepIndex}`;
      let group = mains.find((candidate) => candidate.key === groupKey);
      if (!group) {
        group = { key: groupKey, first: block, count: block.repeat?.count ?? 1, segments: [] };
        mains.push(group);
      }
      if (segment) group.segments.push(segment);
    } else if (block.kind === 'recovery' && previous && !strideLike(previous) && lastRep != null) {
      // The recovery after a rep; the jog between strides stays with the watch (the total mode covers it).
      const segment = segmentOf(block.key, t('After rep {n}', { n: lastRep }), lapsOf, manual, null, false);
      if (segment) recoveries.push(segment);
    }
    previous = block;
  }

  const groups: TreadmillGroup[] = [];
  if (warmup.length) groups.push({ key: 'warmup', title: t('Warm-up'), optional: false, segments: warmup });
  if (strides.length) groups.push({ key: 'strides', title: `Strides · ${strides.length}`, optional: false, segments: strides });
  for (const main of mains) if (main.segments.length) groups.push({ key: main.key, title: mainTitle(main.count, main.first), optional: false, segments: main.segments });
  if (recoveries.length) groups.push({ key: 'recovery', title: t('Recovery · {count}', { count: recoveries.length }), optional: true, segments: recoveries });
  if (cooldown.length) groups.push({ key: 'cooldown', title: t('Cool-down'), optional: false, segments: cooldown });
  return groups;
}

/** km/h from what the athlete typed ("13.4" or "13,4"; pace "4:29"), null when it can't be a run on a treadmill. */
export function parseSpeed(text: string, unit: SpeedUnit): number | null {
  const value = text.trim();
  if (!value) return null;
  if (unit === 'kmh') {
    if (!/^\d{1,2}([.,]\d{0,2})?$/.test(value)) return null;
    const speed = Number(value.replace(',', '.'));
    return speed >= MIN_SPEED_KMH && speed <= MAX_SPEED_KMH ? round(speed, 2) : null;
  }
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  if (!match) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2]);
  return seconds >= MIN_PACE_SECONDS && seconds <= MAX_PACE_SECONDS ? 3600 / seconds : null;
}

export function paceSecondsOf(speedKmh: number): number {
  return Math.round(3600 / speedKmh);
}

export function clockOf(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** The value as the field shows it: "13.4" in km/h, "4:29" as a pace. */
export function formatSpeed(speedKmh: number, unit: SpeedUnit): string {
  return unit === 'kmh' ? speedKmh.toFixed(1) : clockOf(paceSecondsOf(speedKmh));
}

/** One +/− step: 0.1 km/h, or 1 s of pace (+ is the larger number shown). An empty row starts from the watch × 1.08. */
export function stepSpeed(current: number | null, unit: SpeedUnit, direction: 1 | -1, watchSpeedKmh: number): number {
  if (current == null) {
    const start = Math.min(MAX_SPEED_KMH, Math.max(MIN_SPEED_KMH, watchSpeedKmh * FIRST_STEP_FACTOR));
    return unit === 'kmh' ? round(start, 1) : 3600 / paceSecondsOf(start);
  }
  const next = unit === 'kmh'
    ? round(current + direction * 0.1, 1)
    : 3600 / Math.min(MAX_PACE_SECONDS, Math.max(MIN_PACE_SECONDS, paceSecondsOf(current) + direction));
  return Math.min(MAX_SPEED_KMH, Math.max(MIN_SPEED_KMH, next));
}

/** A rep's pace against its target: "On target" / "Slower than the target by X seconds" / "Faster … by X seconds". */
export function gapText(paceSeconds: number, target: { fast: number; slow: number } | null): { text: string; tone: 'good' | 'fast' | 'slow' } | null {
  if (!target) return null;
  const pace = Math.round(paceSeconds);
  if (pace > target.slow + GAP_TOLERANCE_SECONDS) return { text: t('Slower than the target by {seconds} seconds', { seconds: Math.round(pace - target.slow) }), tone: 'slow' };
  if (pace < target.fast - GAP_TOLERANCE_SECONDS) return { text: t('Faster than the target by {seconds} seconds', { seconds: Math.round(target.fast - pace) }), tone: 'fast' };
  return { text: t('At the target'), tone: 'good' };
}

/** The request for "per segment": every lap of a segment with a speed, spread by its time. */
export function segmentsRequest(groups: ReadonlyArray<TreadmillGroup>, speeds: Readonly<Record<string, number | null | undefined>>): SaveManualSplitsRequestDto {
  const laps = groups.flatMap((group) => group.segments).flatMap((segment) => {
    const speed = speeds[segment.key];
    return finite(speed) ? segment.laps.map((lap) => ({ lapIndex: lap.lapIndex, distanceKm: round(speed * lap.seconds / 3600, 3) })) : [];
  });
  return { laps };
}

/**
 * The run's total once "per segment" is saved, as the server counts it: the typed laps plus the watch's untouched
 * laps. Null while no segment has a speed.
 */
export function segmentsTotalKm(
  groups: ReadonlyArray<TreadmillGroup>,
  speeds: Readonly<Record<string, number | null | undefined>>,
  laps: ReadonlyArray<WorkoutLapDto>,
  manual: ManualSplitsDto | null | undefined,
): number | null {
  const typed = new Map(segmentsRequest(groups, speeds).laps.map((lap) => [lap.lapIndex, lap.distanceKm]));
  if (typed.size === 0) return null;
  return round(laps.reduce((sum, lap) => sum + (typed.get(lap.lapIndex) ?? watchKmOf(lap, manual)), 0), 2);
}

/** Every lap the server accepts (15 s or longer), with its watch distance: what "total only" scales. */
export function editableLaps(laps: ReadonlyArray<WorkoutLapDto>, manual: ManualSplitsDto | null | undefined): TreadmillLap[] {
  return laps.filter((lap) => lapSeconds(lap) >= MIN_LAP_SECONDS && watchKmOf(lap, manual) > 0)
    .map((lap) => ({ lapIndex: lap.lapIndex, seconds: lapSeconds(lap), watchKm: watchKmOf(lap, manual) }));
}

/** The watch's whole distance (every lap, short ones too). */
export function watchTotalKm(laps: ReadonlyArray<WorkoutLapDto>, manual: ManualSplitsDto | null | undefined): number {
  return laps.reduce((sum, lap) => sum + watchKmOf(lap, manual), 0);
}

/**
 * "Total only": the factor every editable lap grows by so the whole run reads the treadmill's total; short laps keep
 * their watch distance. Null when the total can't be reached within the speed bounds.
 */
export function totalFactor(typedTotalKm: number, laps: ReadonlyArray<WorkoutLapDto>, manual: ManualSplitsDto | null | undefined): number | null {
  const editable = editableLaps(laps, manual);
  const editableKm = editable.reduce((sum, lap) => sum + lap.watchKm, 0);
  const fixedKm = watchTotalKm(laps, manual) - editableKm;
  if (!finite(typedTotalKm) || typedTotalKm <= fixedKm || editableKm <= 0) return null;
  const factor = (typedTotalKm - fixedKm) / editableKm;
  const inBounds = editable.every((lap) => {
    const speed = lap.watchKm * factor / (lap.seconds / 3600);
    return speed >= MIN_SPEED_KMH && speed <= MAX_SPEED_KMH;
  });
  return inBounds ? factor : null;
}

export function totalRequest(factor: number, laps: ReadonlyArray<WorkoutLapDto>, manual: ManualSplitsDto | null | undefined): SaveManualSplitsRequestDto {
  return { laps: editableLaps(laps, manual).map((lap) => ({ lapIndex: lap.lapIndex, distanceKm: round(lap.watchKm * factor, 3) })) };
}

/** The total the treadmill showed when saved as "total only" (or as the sum of what was saved). */
export function savedTotalKm(laps: ReadonlyArray<WorkoutLapDto>, manual: ManualSplitsDto | null | undefined): number | null {
  if (!manual?.laps.length) return null;
  return round(laps.reduce((sum, lap) => {
    const saved = manual.laps.find((entry) => entry.lapIndex === lap.lapIndex);
    return sum + (saved ? saved.distanceKm : lap.distanceKm);
  }, 0), 2);
}

/** The watch's distance over these laps when any of them carries a treadmill distance; null when none does. */
export function watchKmOver(laps: ReadonlyArray<Pick<WorkoutLapDto, 'lapIndex' | 'distanceKm'>> | null | undefined, manual: ManualSplitsDto | null | undefined): number | null {
  if (!laps?.length || !manual?.applied || !manual.laps.length) return null;
  if (!laps.some((lap) => manual.laps.some((entry) => entry.lapIndex === lap.lapIndex))) return null;
  return laps.reduce((sum, lap) => sum + watchKmOf(lap, manual), 0);
}

/**
 * The stream chart on a treadmill run with typed paces (owner 2026-12-09, phase 2): each sample's pace is scaled by its
 * lap's watch/treadmill distance ratio and its distance re-accumulated the other way, so the line and the distance
 * axis follow the treadmill (2026-12-09, after Michael's run). Heart rate, altitude and cadence stay the
 * watch's. Laps are placed on the elapsed timeline by their cumulative time; the input is returned as is when nothing
 * is applied.
 */
export function treadmillStream(
  stream: WorkoutStreamDto,
  laps: ReadonlyArray<Pick<WorkoutLapDto, 'lapIndex' | 'timeSeconds' | 'exactTimeSeconds'>>,
  manual: ManualSplitsDto | null | undefined,
): WorkoutStreamDto {
  if (!manual?.applied || !manual.laps.length || !stream.points.length) return stream;
  const ratios = new Map(manual.laps
    .filter((entry) => entry.distanceKm > 0 && entry.watchDistanceKm > 0)
    .map((entry) => [entry.lapIndex, entry.watchDistanceKm / entry.distanceKm] as const));
  if (!ratios.size) return stream;
  let end = 0;
  const bounds = [...laps].sort((a, b) => a.lapIndex - b.lapIndex).map((lap) => {
    end += lapSeconds(lap);
    return { end, ratio: ratios.get(lap.lapIndex) ?? 1 };
  });
  let at = 0;
  // Distance is re-accumulated with each lap's treadmill/watch ratio, so the distance axis, the plan bands and the
  // grade (all placed on the typed laps) end at the treadmill's total instead of the watch's.
  let lastWatchD: number | null = null;
  let treadmillD = 0;
  const points = stream.points.map((point) => {
    while (at < bounds.length - 1 && point.t > bounds[at].end) at += 1;
    const ratio = bounds[at]?.ratio ?? 1;
    let d = point.d;
    if (d != null) {
      treadmillD += lastWatchD == null ? d : Math.max(0, d - lastWatchD) / ratio;
      lastWatchD = d;
      d = treadmillD;
    }
    if (ratio === 1 && d === point.d) return point;
    return { ...point, d, pace: point.pace != null ? point.pace * ratio : point.pace };
  });
  return { ...stream, points };
}

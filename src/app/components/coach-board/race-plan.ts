import type { WeekAutofillApplyRun, WeekAutofillBlockedDate } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { formatDurationUnits } from '../../utils/formatters.ts';
import type { AutofillTarget } from './week-autofill.ts';

// Race-day plan ("תכנון יום תחרות"): for every confirmed race the board suggests a negative-split race workout
// plus a separate warm-up with Strides done before it. Pure: nothing is saved until the coach approves it with
// the week's other suggestions.

export type RaceDistance = '5K' | '10K' | 'HM' | 'M';
/** A standard distance, or any other race by its km ("15K"). */
export type RacePlanDistance = RaceDistance | `${number}K`;

type SegmentRule = { untilKm: number | null; deltaSeconds: number; label: 'opening' | 'middle' | 'finish' };

type RaceDistanceSpec = {
  officialKm: number;
  /** Extra distance a race measures on the watch (tangents, weaving): always planned for. */
  excessKm: number;
  /** Segments from the start; the last one runs to the finish and its pace is solved from the goal. */
  segments: SegmentRule[];
  warmupKm: number;
};

export const RACE_DISTANCES: Record<RaceDistance, RaceDistanceSpec> = {
  '5K': {
    officialKm: 5,
    excessKm: 0.15,
    segments: [{ untilKm: 3, deltaSeconds: 3, label: 'opening' }, { untilKm: null, deltaSeconds: 0, label: 'finish' }],
    warmupKm: 3,
  },
  '10K': {
    officialKm: 10,
    excessKm: 0.2,
    segments: [
      { untilKm: 5, deltaSeconds: 4, label: 'opening' },
      { untilKm: 9, deltaSeconds: -2, label: 'middle' },
      { untilKm: null, deltaSeconds: 0, label: 'finish' },
    ],
    warmupKm: 3,
  },
  HM: {
    officialKm: 21.0975,
    excessKm: 0.3,
    segments: [
      { untilKm: 10, deltaSeconds: 5, label: 'opening' },
      { untilKm: 18, deltaSeconds: -2, label: 'middle' },
      { untilKm: null, deltaSeconds: 0, label: 'finish' },
    ],
    warmupKm: 2,
  },
  M: {
    officialKm: 42.195,
    excessKm: 0.4,
    segments: [
      { untilKm: 21, deltaSeconds: 5, label: 'opening' },
      { untilKm: 35, deltaSeconds: -1, label: 'middle' },
      { untilKm: null, deltaSeconds: 0, label: 'finish' },
    ],
    warmupKm: 1,
  },
};

export const RACE_STRIDES = 4;
/** The backend's limit: a split per km on a marathon still fits. */
export const MAX_RACE_SEGMENTS = 45;
const MIN_SEGMENT_KM = 0.1;
export const STRIDE_METERS = 100;
const DISTANCE_TOLERANCE_KM = 0.15;
/** Shorter races have an opening and a finish only, like a 5K. */
const CUSTOM_MIDDLE_MIN_KM = 8;

export type RaceSegment = { distanceKm: number; paceSeconds: number };

export type RaceWarmup = { enabled: boolean; km: number; strides: number };

/** What the coach changed in a race-day plan; kept with the week's other local edits until approval. */
export type RaceDayEdit = {
  /** Set once a segment's pace or distance was edited: the plan no longer follows the goal. */
  segments?: RaceSegment[];
  /** A goal for this plan only (the race event keeps its own). */
  goalSeconds?: number;
  warmup?: RaceWarmup;
};

/** pending_approval: the athlete set a goal the coach has not approved yet (no splits until then). */
export type RaceDayPlanStatus = 'ok' | 'missing_goal' | 'pending_approval' | 'missing_distance';

export type RaceDayPlan = {
  date: string;
  eventId: string;
  title: string;
  priority: string | null;
  /** Null while the race has no distance (status missing_distance). */
  distance: RacePlanDistance | null;
  /** Official distance + excess; 0 without a distance. */
  planKm: number;
  status: RaceDayPlanStatus;
  goalSeconds: number | null;
  /** Empty when the goal is missing. */
  segments: RaceSegment[];
  warmup: RaceWarmup;
  /** The coach changed the segments by hand. */
  edited: boolean;
};

// ---- distances and times -------------------------------------------------------------------------------

/** A standard distance (5K, 10K, HM, M) within 150 m; null for any other distance. */
export function classifyRaceDistance(km: number | null | undefined): RaceDistance | null {
  if (typeof km !== 'number' || !Number.isFinite(km) || km <= 0) return null;
  const match = (Object.keys(RACE_DISTANCES) as RaceDistance[])
    .find((key) => Math.abs(RACE_DISTANCES[key].officialKm - km) <= DISTANCE_TOLERANCE_KM);
  return match ?? null;
}

/** The plan's distance: the standard one, else the race's own km ("15K"); null without a distance. */
export function racePlanDistance(km: number | null | undefined): RacePlanDistance | null {
  if (typeof km !== 'number' || !Number.isFinite(km) || km <= 0) return null;
  return classifyRaceDistance(km) ?? `${round1(km)}K`;
}

const STANDARD_SPECS = Object.values(RACE_DISTANCES);

/** The extra km grows with the distance: between two standard distances it sits on the line between them. */
function excessFor(km: number): number {
  const upper = STANDARD_SPECS.findIndex((spec) => spec.officialKm >= km);
  if (upper <= 0) return STANDARD_SPECS[upper < 0 ? STANDARD_SPECS.length - 1 : 0]!.excessKm;
  const [low, high] = [STANDARD_SPECS[upper - 1]!, STANDARD_SPECS[upper]!];
  const excess = low.excessKm + ((km - low.officialKm) / (high.officialKm - low.officialKm)) * (high.excessKm - low.excessKm);
  return Math.round(excess * 20) / 20;
}

/** Any other distance runs like the standard one below it: the same pace steps and warm-up, its own split points. */
function customSpec(km: number): RaceDistanceSpec {
  const base = [...STANDARD_SPECS].reverse().find((spec) => spec.officialKm <= km) ?? STANDARD_SPECS[0]!;
  const opening = base.segments[0]!.deltaSeconds;
  const middle = base.segments.length > 2 ? base.segments[1]!.deltaSeconds : -2;
  const segments: SegmentRule[] = km < CUSTOM_MIDDLE_MIN_KM
    ? [{ untilKm: Math.max(1, Math.round(km * 0.6)), deltaSeconds: opening, label: 'opening' }, { untilKm: null, deltaSeconds: 0, label: 'finish' }]
    : [
      { untilKm: Math.round(km / 2), deltaSeconds: opening, label: 'opening' },
      { untilKm: Math.round(km * 0.88), deltaSeconds: middle, label: 'middle' },
      { untilKm: null, deltaSeconds: 0, label: 'finish' },
    ];
  return { officialKm: km, excessKm: excessFor(km), segments, warmupKm: base.warmupKm };
}

export function raceDistanceSpec(distance: RacePlanDistance): RaceDistanceSpec {
  return RACE_DISTANCES[distance as RaceDistance] ?? customSpec(Number.parseFloat(distance));
}

export function planDistanceKm(distance: RacePlanDistance): number {
  const spec = raceDistanceSpec(distance);
  return round2(spec.officialKm + spec.excessKm);
}

/** "45:00", "1:35:00" → seconds; null when it is not a time. */
export function parseGoalTime(value: string | null | undefined): number | null {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec((value ?? '').trim());
  if (!match) return null;
  const [first, second, third] = [match[1], match[2], match[3]].map((part) => (part == null ? null : Number(part)));
  const seconds = third == null ? first! * 60 + second! : first! * 3600 + second! * 60 + third;
  return seconds > 0 ? seconds : null;
}

/** 2700 → "45:00", 5700 → "1:35:00". */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function formatPace(seconds: number): string {
  const value = Math.round(seconds);
  return `${Math.floor(value / 60)}:${pad(value % 60)}`;
}

export function formatKm(km: number): string {
  return String(round2(km));
}

// ---- the negative split -------------------------------------------------------------------------------

/**
 * Average pace = goal / plan distance, so the goal is met on the longer distance too. Each segment runs at the
 * average plus its delta (rounded to a second); the finish pace is solved so the total equals the goal.
 */
export function buildNegativeSplit(distance: RacePlanDistance, goalSeconds: number): RaceSegment[] {
  const spec = raceDistanceSpec(distance);
  const planKm = planDistanceKm(distance);
  const average = goalSeconds / planKm;
  const segments: RaceSegment[] = [];
  let fromKm = 0;
  let usedSeconds = 0;
  spec.segments.forEach((rule) => {
    const untilKm = rule.untilKm ?? planKm;
    const distanceKm = round2(untilKm - fromKm);
    if (rule.untilKm == null) {
      segments.push({ distanceKm, paceSeconds: Math.round((goalSeconds - usedSeconds) / distanceKm) });
    } else {
      const paceSeconds = Math.round(average + rule.deltaSeconds);
      segments.push({ distanceKm, paceSeconds });
      usedSeconds += paceSeconds * distanceKm;
    }
    fromKm = untilKm;
  });
  return segments;
}

export function segmentLabel(distance: RacePlanDistance, index: number, count: number): string {
  const spec = raceDistanceSpec(distance);
  const rule = spec.segments[index];
  const label = rule && spec.segments.length === count ? rule.label : index === count - 1 ? 'finish' : index === 0 ? 'opening' : 'middle';
  return label === 'opening' ? t('Opening') : label === 'middle' ? t('Middle') : t('Finish');
}

export function planTotals(segments: readonly RaceSegment[]): { km: number; seconds: number } {
  return {
    km: round2(segments.reduce((sum, item) => sum + item.distanceKm, 0)),
    seconds: segments.reduce((sum, item) => sum + item.distanceKm * item.paceSeconds, 0),
  };
}

/** Cumulative time at the end of each segment. */
export function cumulativeSeconds(segments: readonly RaceSegment[]): number[] {
  let total = 0;
  return segments.map((item) => (total += item.distanceKm * item.paceSeconds));
}

/** Within a second of the goal: the rounding of the paces, not a different plan. */
/** Paces are whole seconds, so the finish can miss the goal by half a second per km of the last segment. */
export function meetsGoal(segments: readonly RaceSegment[], goalSeconds: number): boolean {
  const tolerance = Math.max(1, (segments[segments.length - 1]?.distanceKm ?? 0) / 2);
  return Math.abs(planTotals(segments).seconds - goalSeconds) <= tolerance;
}

// ---- the coach's own splits -----------------------------------------------------------------------------

/** Whether "Add segment" can split one more: under the limit and a segment long enough to halve. */
export function canAddSegment(segments: readonly RaceSegment[]): boolean {
  return segments.length > 0 && segments.length < MAX_RACE_SEGMENTS && segments.some((item) => item.distanceKm >= MIN_SEGMENT_KM * 2);
}

/**
 * One more split: the finish is halved (the longest segment when the finish is too short to halve). Both halves
 * keep the pace, so the total distance and time do not move until the coach changes a pace.
 */
export function addSegment(segments: readonly RaceSegment[]): RaceSegment[] {
  if (!canAddSegment(segments)) return [...segments];
  const last = segments.length - 1;
  const longest = segments.reduce((best, item, index) => (item.distanceKm > segments[best]!.distanceKm ? index : best), 0);
  const index = segments[last]!.distanceKm >= MIN_SEGMENT_KM * 2 ? last : longest;
  const target = segments[index]!;
  const first = round2(Math.round((target.distanceKm / 2) * 10) / 10 || target.distanceKm / 2);
  const second = round2(target.distanceKm - first);
  return [...segments.slice(0, index), { ...target, distanceKm: first }, { ...target, distanceKm: second }, ...segments.slice(index + 1)];
}

/** A removed segment's distance joins the one before it (the next one for the first), so the total stays. */
export function removeSegment(segments: readonly RaceSegment[], index: number): RaceSegment[] {
  if (segments.length <= 1 || index < 0 || index >= segments.length) return [...segments];
  const into = index === 0 ? 1 : index - 1;
  const removed = segments[index]!;
  return segments
    .map((item, at) => (at === into ? { ...item, distanceKm: round2(item.distanceKm + removed.distanceKm) } : item))
    .filter((_, at) => at !== index);
}

/** "0–5" km for each segment: the label once the coach's splits differ from the default plan. */
export function segmentRanges(segments: readonly RaceSegment[]): string[] {
  let from = 0;
  return segments.map((item) => {
    const to = round2(from + item.distanceKm);
    const label = `${formatKm(from)}–${formatKm(to)}`;
    from = to;
    return label;
  });
}

/** "Slower than the goal by 10s" / "Faster than the goal by 2m5s": words, never a + or − sign. */
export function describeGoalGap(diffSeconds: number): string {
  const seconds = Math.round(Math.abs(diffSeconds));
  const amount = formatDurationUnits(seconds);
  return diffSeconds > 0 ? t('Slower than the goal by {amount}', { amount }) : t('Faster than the goal by {amount}', { amount });
}

export function warmupKm(warmup: RaceWarmup): number {
  return warmup.enabled ? round2(warmup.km + (warmup.strides * STRIDE_METERS) / 1000) : 0;
}

// ---- plans for a week ---------------------------------------------------------------------------------

export type RaceDayInput = {
  blockedDates: readonly WeekAutofillBlockedDate[];
  /** Live assignments of the athlete in the week (date + type). */
  assignments: ReadonlyArray<{ scheduledDate: string; workoutType?: string | null; code?: string | null }>;
  unplannedDates: ReadonlySet<string>;
  today: string;
  edits?: Readonly<Record<string, RaceDayEdit>>;
};

export function isRaceDayAssignment(item: { workoutType?: string | null; code?: string | null }): boolean {
  const code = (item.code ?? '').toUpperCase();
  return (item.workoutType ?? '').toLowerCase() === 'race' || code.startsWith('RACE') || code.startsWith('WU ');
}

/**
 * The race-day plans of the week: a confirmed race, today or later, not yet planned on the board (a race workout there) and not already run (an unplanned run synced that day).
 */
export function buildRaceDayPlans(input: RaceDayInput): RaceDayPlan[] {
  const seen = new Set<string>();
  const plans: RaceDayPlan[] = [];
  input.blockedDates.forEach((item) => {
    const date = (item.date || '').slice(0, 10);
    if (item.reason !== 'race' || seen.has(date) || date < input.today) return;
    // A race without a distance gets the marker.
    const distance = racePlanDistance(item.distanceKm);
    if (input.unplannedDates.has(date)) return;
    if (input.assignments.some((row) => row.scheduledDate.slice(0, 10) === date && isRaceDayAssignment(row))) return;
    seen.add(date);

    const edit = input.edits?.[date];
    // Splits come only from the coach-approved goal; older backends (no approved field) keep the race goal.
    const approvedOnly = item.approvedGoalSeconds !== undefined || item.approvedGoalTime !== undefined;
    const approved = approvedOnly
      ? item.approvedGoalSeconds ?? parseGoalTime(item.approvedGoalTime)
      : item.goalTimeSeconds ?? parseGoalTime(item.goalTime);
    const goalSeconds = edit?.goalSeconds ?? approved;
    const awaitsApproval = !goalSeconds && Boolean(item.goalTimeSeconds ?? parseGoalTime(item.goalTime));
    const segments = distance && goalSeconds ? (edit?.segments ?? buildNegativeSplit(distance, goalSeconds)) : [];
    plans.push({
      date,
      eventId: item.eventId ?? '',
      title: item.title ?? '',
      priority: item.racePriority ?? null,
      distance,
      planKm: distance ? planDistanceKm(distance) : 0,
      status: !distance ? 'missing_distance' : goalSeconds ? 'ok' : awaitsApproval ? 'pending_approval' : 'missing_goal',
      goalSeconds: goalSeconds ?? null,
      segments,
      warmup: edit?.warmup ?? { enabled: true, km: distance ? raceDistanceSpec(distance).warmupKm : 2, strides: RACE_STRIDES },
      edited: Boolean(edit?.segments),
    });
  });
  return plans.sort((a, b) => a.date.localeCompare(b.date));
}

/** The plan with the coach's edit on top: a goal change re-plans the segments unless they were edited by hand. */
export function withRaceEdit(plan: RaceDayPlan, edit: RaceDayEdit): RaceDayPlan {
  const goalSeconds = edit.goalSeconds ?? plan.goalSeconds;
  const segments = edit.segments ?? (plan.distance && goalSeconds ? buildNegativeSplit(plan.distance, goalSeconds) : []);
  return {
    ...plan,
    goalSeconds,
    segments,
    warmup: edit.warmup ?? plan.warmup,
    status: !plan.distance ? 'missing_distance' : goalSeconds ? 'ok' : plan.status === 'pending_approval' ? 'pending_approval' : 'missing_goal',
    edited: Boolean(edit.segments),
  };
}

/** Km the race day adds to the week: the race (planned or default distance) and, with a plan, the warm-up. */
export function raceDayKm(plan: RaceDayPlan, offered: boolean): number {
  const race = plan.segments.length > 0 ? planTotals(plan.segments).km : plan.planKm;
  return round2(race + (offered && plan.status === 'ok' ? warmupKm(plan.warmup) : 0));
}

// ---- names and the apply call --------------------------------------------------------------------------

/** "RACE · 10K · 45:00" (the approved TYPE · block · total pattern). */
export function raceCode(plan: Pick<RaceDayPlan, 'distance' | 'goalSeconds'>): string {
  return ['RACE', plan.distance ?? null, plan.goalSeconds ? formatDuration(plan.goalSeconds) : null].filter(Boolean).join(' · ');
}

export function warmupCode(warmup: RaceWarmup): string {
  return `WU · ${formatKm(warmup.km)}K${warmup.strides > 0 ? ` + ${warmup.strides}×Strides` : ''}`;
}

export function raceName(plan: Pick<RaceDayPlan, 'title' | 'distance'>): string {
  const title = plan.title.trim();
  const distance = plan.distance ?? '';
  if (!title) return t('Race {distance}', { distance }).trim();
  return distance && !title.includes(distance) ? `${title} · ${distance}` : title;
}

export function toRaceApplyRuns(plan: RaceDayPlan, easyTarget: AutofillTarget): WeekAutofillApplyRun[] {
  if (plan.status !== 'ok' || plan.segments.length === 0) return [];
  const runs: WeekAutofillApplyRun[] = [];
  if (plan.warmup.enabled && plan.warmup.km > 0) {
    runs.push({
      date: plan.date,
      distanceKm: round1(plan.warmup.km),
      kind: 'warmup',
      slot: 'single',
      name: t('Race warm-up'),
      code: warmupCode(plan.warmup),
      target: easyTarget,
      stridesCount: plan.warmup.strides,
    });
  }
  runs.push({
    date: plan.date,
    distanceKm: planTotals(plan.segments).km,
    kind: 'race',
    slot: 'single',
    name: raceName(plan),
    code: raceCode(plan),
    segments: plan.segments.map((item) => ({ distanceKm: round2(item.distanceKm), paceSeconds: Math.round(item.paceSeconds) })),
  });
  return runs;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

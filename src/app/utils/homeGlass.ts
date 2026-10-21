// Pure helpers for the Glass Home screen: this week's plan progress (from the backend
// `executionStatus`), averaged D2 compliance, and the next workout's step bar.
import { normalizeExecutionStatus } from '../api/execution-status.ts';
import type { ComplianceSummaryDto } from '../api/contracts';
import { classifyStepIntensity, type StepIntensity } from '../components/planning/builder-structure.ts';
import { planFocus } from '../components/planning/structure-motif.ts';
import { t, tk } from '../i18n/i18n.ts';

export type WeekPlanItem = {
  scheduledDate: string;
  assignedWorkoutId: string | null;
  executionStatus?: string | null;
  compliance?: ComplianceSummaryDto | null;
  /** Planned (estimated) distance. */
  distanceMeters?: number | null;
};

export type WeekPlanSummary = {
  /** Planned workouts scheduled in the week (cancelled excluded). */
  total: number;
  /** completed + partial. */
  done: number;
  completed: number;
  partial: number;
  missed: number;
  /** Still ahead (executionStatus planned). */
  upcoming: number;
};

function dayKey(value: string | null | undefined) {
  return (value || '').trim().slice(0, 10);
}

export function isInWeek(value: string | null | undefined, weekStart: string, weekEnd: string) {
  const key = dayKey(value);
  const start = dayKey(weekStart);
  const end = dayKey(weekEnd);
  return Boolean(key && start && end && key >= start && key <= end);
}

/** Counts this week's planned workouts by backend status. Items without a status are not counted as done. */
export function summarizeWeekPlan(items: ReadonlyArray<WeekPlanItem>, weekStart: string, weekEnd: string): WeekPlanSummary {
  const summary: WeekPlanSummary = { total: 0, done: 0, completed: 0, partial: 0, missed: 0, upcoming: 0 };
  items.forEach((item) => {
    if (!item.assignedWorkoutId || !isInWeek(item.scheduledDate, weekStart, weekEnd)) return;
    const status = normalizeExecutionStatus(item.executionStatus);
    if (status === 'cancelled' || status === 'unplanned') return;
    summary.total += 1;
    if (status === 'completed') summary.completed += 1;
    if (status === 'partial') summary.partial += 1;
    if (status === 'missed') summary.missed += 1;
    if (status === 'planned') summary.upcoming += 1;
  });
  summary.done = summary.completed + summary.partial;
  return summary;
}

/** Sum of the week's planned (estimated) km, cancelled workouts left out; 0 when nothing has a distance. */
export function sumWeekPlannedKm(items: ReadonlyArray<WeekPlanItem>, weekStart: string, weekEnd: string): number {
  const meters = items.reduce((sum, item) => {
    if (!item.assignedWorkoutId || !isInWeek(item.scheduledDate, weekStart, weekEnd)) return sum;
    const status = normalizeExecutionStatus(item.executionStatus);
    if (status === 'cancelled' || status === 'unplanned') return sum;
    const distance = item.distanceMeters;
    return typeof distance === 'number' && Number.isFinite(distance) && distance > 0 ? sum + distance : sum;
  }, 0);
  return Math.round(meters / 100) / 10;
}

export type ComplianceAverages = {
  /** Number of items with a compliance result. */
  evaluated: number;
  scorePercent: number | null;
  paceAccuracyPercent: number | null;
  distanceAccuracyPercent: number | null;
  stepsHit: number | null;
  stepsTotal: number | null;
};

function average(values: number[]) {
  return values.length > 0 ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 100) : null;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Averages the D2 compliance summaries of the given items; every field is null when no item has it. */
export function averageCompliance(items: ReadonlyArray<{ compliance?: ComplianceSummaryDto | null }>): ComplianceAverages {
  const scores: number[] = [];
  const pace: number[] = [];
  const distance: number[] = [];
  let stepsHit = 0;
  let stepsTotal = 0;
  let hasSteps = false;
  let evaluated = 0;

  items.forEach(({ compliance }) => {
    if (!compliance) return;
    const score = finite(compliance.score) ? compliance.score : finite(compliance.scorePercent) ? compliance.scorePercent / 100 : null;
    if (score == null) return;
    evaluated += 1;
    scores.push(score);
    if (finite(compliance.paceAccuracy)) pace.push(compliance.paceAccuracy);
    if (finite(compliance.distanceAccuracy)) distance.push(compliance.distanceAccuracy);
    if (finite(compliance.stepsHit) && finite(compliance.stepsTotal) && compliance.stepsTotal > 0) {
      hasSteps = true;
      stepsHit += compliance.stepsHit;
      stepsTotal += compliance.stepsTotal;
    }
  });

  return {
    evaluated,
    scorePercent: average(scores),
    paceAccuracyPercent: average(pace),
    distanceAccuracyPercent: average(distance),
    stepsHit: hasSteps ? stepsHit : null,
    stepsTotal: hasSteps ? stepsTotal : null,
  };
}

export type StepBarStep = {
  stepType: string;
  durationKind?: string | null;
  durationValue?: number | null;
  durationUnit?: string | null;
  /** The coach's target ("I", "fast", "4:05"); decides how hard a run step is. */
  plannedNotes?: string | null;
  repeatCount?: number | null;
  stepEstimate?: { estimatedDurationSeconds?: number | null } | null;
  children?: StepBarStep[] | null;
};

export type StepBarSegment = {
  key: string;
  kind: 'work' | 'easy';
  /** Three levels for the Home wave: hard work, easy running (warm-up, cool-down, easy runs), recovery. */
  intensity: StepIntensity;
  /** Estimated length of the step. */
  seconds: number;
  /** Relative width (sums to 100 across segments, rounded to 0.1). */
  percent: number;
  label: string;
  /** The top-level repeat this step belongs to (one key for every repetition); undefined outside a repeat. */
  group?: string;
  /** Warm-up or cool-down outside a repeat. */
  bookend?: boolean;
};

const EASY_STEP_TYPES = new Set(['warmup', 'cooldown', 'recover', 'recovery', 'rest']);
const RECOVERY_STEP_TYPES = new Set(['recover', 'recovery', 'rest']);
const MAX_SEGMENTS = 40;
const DEFAULT_PACE_SECONDS_PER_KM = 330;

function toSeconds(step: StepBarStep) {
  const estimate = step.stepEstimate?.estimatedDurationSeconds;
  if (finite(estimate) && estimate > 0) return estimate;
  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return 60;
  const unit = (step.durationUnit || '').trim().toLowerCase();
  if (step.durationKind === 'time') {
    if (unit.startsWith('min')) return value * 60;
    if (unit.startsWith('h')) return value * 3600;
    return value;
  }
  if (step.durationKind === 'distance') {
    const km = unit === 'km' || unit.startsWith('kilo') ? value : unit === 'mi' ? value * 1.609 : value / 1000;
    return km * DEFAULT_PACE_SECONDS_PER_KM;
  }
  return 60;
}

/** Warm-up and cool-down are easy running, recover/rest is recovery; a run step follows its target. A run step without a target inside a repeat is the work of the repeat. */
function stepIntensity(step: StepBarStep, inRepeat: boolean): StepIntensity {
  const type = (step.stepType || '').trim().toLowerCase();
  if (type === 'warmup' || type === 'cooldown') return 'easy';
  if (RECOVERY_STEP_TYPES.has(type)) return 'recovery';
  const notes = (step.plannedNotes || '').trim();
  if (!notes) return inRepeat ? 'hard' : 'easy';
  const intensity = classifyStepIntensity({ stepType: 'run', plannedNotes: notes });
  return intensity === 'recovery' ? 'easy' : intensity;
}

function formatStepLabel(stepType: string) {
  const normalized = stepType.trim().toLowerCase();
  if (normalized === 'warmup') return t('Warm-up');
  if (normalized === 'cooldown') return t('Cool-down');
  if (!normalized) return t('Step');
  return t(normalized[0].toUpperCase() + normalized.slice(1));
}

/**
 * Flattens a planned workout (repeats expanded) into proportional bar segments: work steps
 * (run / interval) vs easy steps (warm-up, cool-down, recovery, rest). Widths use the step
 * estimate when present, else the planned duration (distance at an easy reference pace).
 */
export function buildStepBarSegments(steps: ReadonlyArray<StepBarStep> | null | undefined): StepBarSegment[] {
  const raw: Array<{ key: string; kind: 'work' | 'easy'; intensity: StepIntensity; seconds: number; label: string; group?: string; bookend?: boolean }> = [];

  const walk = (list: ReadonlyArray<StepBarStep>, prefix: string, inRepeat = false, group?: string) => {
    list.forEach((step, index) => {
      if (raw.length >= MAX_SEGMENTS) return;
      const key = `${prefix}${index}`;
      if ((step.stepType || '').toLowerCase() === 'repeat') {
        const count = Math.max(1, Math.min(20, Number(step.repeatCount) || 1));
        for (let iteration = 0; iteration < count; iteration += 1) walk(step.children ?? [], `${key}.${iteration}.`, true, group ?? key);
        return;
      }
      const type = (step.stepType || '').toLowerCase();
      raw.push({
        key,
        kind: EASY_STEP_TYPES.has(type) ? 'easy' : 'work',
        intensity: stepIntensity(step, inRepeat),
        seconds: toSeconds(step),
        label: formatStepLabel(type),
        ...(group ? { group } : { bookend: type === 'warmup' || type === 'cooldown' }),
      });
    });
  };
  walk(steps ?? [], '');

  const total = raw.reduce((sum, segment) => sum + segment.seconds, 0);
  if (total <= 0) return [];
  return raw.map((segment) => ({
    key: segment.key,
    kind: segment.kind,
    intensity: segment.intensity,
    seconds: segment.seconds,
    label: segment.label,
    percent: Math.round((segment.seconds / total) * 1000) / 10,
    ...(segment.group ? { group: segment.group } : {}),
    ...(segment.bookend ? { bookend: true } : {}),
  }));
}

/**
 * Main-set focus for the Home blocks, as on the planned-workout chart: the longest repeat is the main set and takes
 * at least 60% of the width; warm-up, cool-down and easy steps shorter than it become slivers. Per segment: whether
 * it is a sliver and its flex-grow (without a repeat, every segment keeps its length).
 */
export function focusStepBar(segments: ReadonlyArray<StepBarSegment>): Array<{ strip: boolean; grow: number }> {
  const chapters: Array<{ members: number[]; weight: number; group?: string }> = [];
  segments.forEach((segment, index) => {
    const last = chapters[chapters.length - 1];
    if (segment.group && last?.group === segment.group) {
      last.members.push(index);
      last.weight += segment.seconds;
      return;
    }
    chapters.push({ members: [index], weight: segment.seconds, group: segment.group });
  });
  const main = chapters.reduce<(typeof chapters)[number] | null>((best, chapter) => (chapter.group && chapter.weight > (best?.weight ?? 0) ? chapter : best), null);
  const plan = planFocus(chapters.map((chapter) => {
    const first = segments[chapter.members[0]];
    return { weight: chapter.weight, main: chapter === main, bookend: !chapter.group && first.bookend === true, easy: !chapter.group && first.intensity !== 'hard' };
  }));
  const result = segments.map((segment) => ({ strip: false, grow: Math.max(segment.seconds, 1) }));
  chapters.forEach((chapter, index) => {
    const scale = plan[index].grow / Math.max(chapter.weight, 1);
    chapter.members.forEach((member) => {
      result[member] = { strip: plan[index].strip, grow: Math.max(segments[member].seconds, 1) * scale };
    });
  });
  return result;
}

const WAVE_MIN_BARS = 24;
const WAVE_MAX_BARS = 64;

/**
 * The Home "wave": the workout as thin bars, about one per minute (24 to 64 bars), each bar the
 * intensity of the moment it stands for. Every hard step keeps at least one bar, so a short
 * rep never disappears between two long easy steps.
 */
export function buildWaveBars(segments: ReadonlyArray<Pick<StepBarSegment, 'intensity' | 'seconds'>>): StepIntensity[] {
  const total = segments.reduce((sum, segment) => sum + Math.max(0, segment.seconds), 0);
  if (total <= 0) return [];
  const count = Math.max(WAVE_MIN_BARS, Math.min(WAVE_MAX_BARS, Math.round(total / 60)));
  const step = total / count;
  const starts: number[] = [];
  let at = 0;
  segments.forEach((segment) => { starts.push(at); at += Math.max(0, segment.seconds); });
  const bars: StepIntensity[] = [];
  const owner: number[] = [];
  let index = 0;
  for (let bar = 0; bar < count; bar += 1) {
    const middle = (bar + 0.5) * step;
    while (index < segments.length - 1 && starts[index + 1] <= middle) index += 1;
    bars.push(segments[index].intensity);
    owner.push(index);
  }
  segments.forEach((segment, position) => {
    if (segment.intensity !== 'hard' || owner.includes(position) || segment.seconds <= 0) return;
    const bar = Math.min(count - 1, Math.floor((starts[position] + segment.seconds / 2) / step));
    bars[bar] = 'hard';
  });
  return bars;
}

/** "1 missed · 2 to come" under the week's done / on-target line; '' when there is nothing to add. */
export function formatWeekPlanCounts(plan: Pick<WeekPlanSummary, 'missed' | 'upcoming'>): string {
  return [plan.missed > 0 ? t('{count} missed', { count: plan.missed }) : '', plan.upcoming > 0 ? t('{count} to come', { count: plan.upcoming }) : ''].filter(Boolean).join(' · ');
}

export type GarminSyncChip = {
  /** planned = the Glass "sync" look; neutral while the first import is still running. */
  tone: 'planned' | 'neutral';
  text: string;
};

const SYNC_WEEKDAYS = [tk('Sun'), tk('Mon'), tk('Tue'), tk('Wed'), tk('Thu'), tk('Fri'), tk('Sat')];

function padTwo(value: number) {
  return String(value).padStart(2, '0');
}

function startOfLocalDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

/** "today 07:12", "yesterday 07:12", "Tue 07:12" within a week, else "03/10"; '' when unknown. */
export function formatSyncWhen(lastSyncAt: string | null | undefined, now: Date = new Date()): string {
  const raw = (lastSyncAt ?? '').trim();
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  const time = `${padTwo(parsed.getHours())}:${padTwo(parsed.getMinutes())}`;
  const daysAgo = Math.round((startOfLocalDay(now) - startOfLocalDay(parsed)) / 86_400_000);
  if (daysAgo <= 0) return t('today {time}', { time });
  if (daysAgo === 1) return t('yesterday {time}', { time });
  if (daysAgo < 7) return t('{day} {time}', { day: t(SYNC_WEEKDAYS[parsed.getDay()]), time });
  return `${padTwo(parsed.getDate())}/${padTwo(parsed.getMonth() + 1)}`;
}

/**
 * The small Garmin chip next to the greeting, or null when Garmin is not connected (Home then shows
 * the connect card instead). The word carries the state; the tone is a second cue.
 */
export function resolveGarminSyncChip(input: {
  connected: boolean;
  syncStatus?: string | null;
  lastSyncAt?: string | null;
  now?: Date;
}): GarminSyncChip | null {
  if (!input.connected) return null;
  if ((input.syncStatus ?? '').trim().toLowerCase() === 'syncing') return { tone: 'neutral', text: t('Garmin syncing…') };
  const when = formatSyncWhen(input.lastSyncAt, input.now);
  return { tone: 'planned', text: when ? t('Garmin synced {when}', { when }) : t('Garmin connected') };
}

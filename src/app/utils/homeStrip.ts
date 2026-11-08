// Pure helpers for the redesigned Home (sheet A1): the 7-day strip, the one-line week progress and
// the greeting. No React, so it runs under `node --test`.
import { normalizeExecutionStatus } from '../api/execution-status.ts';
import { readDayKey, toTodayKey } from './homeToday.ts';
import { getLocale, t } from '../i18n/i18n.ts';

export type StripDayState = 'done' | 'partial' | 'missed' | 'planned' | 'rest';

export type StripDay = {
  key: string;
  /** Day of the month, "18". */
  dayNumber: string;
  /** Narrow weekday in the app language ("א׳"). */
  weekday: string;
  state: StripDayState;
  isToday: boolean;
  /** Spoken description, e.g. "Sunday 18: Done". */
  ariaLabel: string;
};

export type StripWorkout = {
  scheduledDate: string;
  executionStatus?: unknown;
  status?: string | null;
  type?: string | null;
  assignedWorkoutId?: string | null;
  activityId?: string | null;
};

export type StripMileagePoint = {
  currentDate: string;
  currentDistanceKm?: number | null;
  comparisonDistanceKm?: number | null;
};

function km(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function parseKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function stateLabel(state: StripDayState) {
  switch (state) {
    case 'done': return t('Done');
    case 'partial': return t('Partial');
    case 'missed': return t('Missed');
    case 'planned': return t('Planned');
    default: return t('Rest day');
  }
}

/**
 * Seven days from `weekStart` (Sunday). A day is filled when it has a finished run (done / partial),
 * red when a planned workout was missed, an outline while a planned workout is still to come, and dim
 * on a rest day. A run without a plan counts as done.
 */
export function buildWeekStrip(input: {
  weekStart: string;
  todayKey: string;
  workouts: ReadonlyArray<StripWorkout>;
  mileage: ReadonlyArray<StripMileagePoint>;
}): StripDay[] {
  const start = readDayKey(input.weekStart);
  if (!start) return [];
  const first = parseKey(start);
  const ranKm = new Map<string, number>();
  for (const point of input.mileage) {
    const key = readDayKey(point.currentDate);
    if (key) ranKm.set(key, km(point.currentDistanceKm));
  }

  const days: StripDay[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + offset);
    const key = toTodayKey(date);
    const plans = input.workouts.filter((item) => readDayKey(item.scheduledDate) === key
      && Boolean(item.assignedWorkoutId) && item.type !== 'activity' && normalizeExecutionStatus(item.executionStatus) !== 'cancelled');
    const statuses = plans.map((item) => normalizeExecutionStatus(item.executionStatus));
    const ran = (ranKm.get(key) ?? 0) > 0;

    let state: StripDayState = 'rest';
    if (statuses.includes('completed')) state = 'done';
    else if (statuses.includes('partial')) state = 'partial';
    else if (ran) state = 'done';
    else if (statuses.includes('missed')) state = 'missed';
    else if (plans.length > 0) state = key < input.todayKey && statuses.every((s) => s === null) ? 'missed' : 'planned';

    days.push({
      key,
      dayNumber: String(date.getDate()),
      weekday: date.toLocaleDateString(getLocale(), { weekday: 'narrow' }),
      state,
      isToday: key === input.todayKey,
      ariaLabel: t('{day}: {state}', { day: date.toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric' }), state: stateLabel(state) }),
    });
  }
  return days;
}

export type WeekProgress = {
  doneKm: number;
  /** Target, else planned km; null when neither exists (no bar). */
  totalKm: number | null;
  /** 0..100 */
  percent: number;
  /** Km up to today minus last week's same days; null without last-week data. */
  deltaKm: number | null;
  /** "21 of 48 km" / "21 km this week". */
  volumeText: string;
  /** "4 km more than last week", "Same as last week", '' without data. */
  compareText: string;
};

function oneDecimal(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function buildWeekProgress(input: {
  doneKm: number | null | undefined;
  totalKm: number | null | undefined;
  /** The total is the coach's weekly target (not the sum of the planned workouts). */
  totalIsTarget?: boolean;
  mileage: ReadonlyArray<StripMileagePoint>;
  todayKey: string;
}): WeekProgress {
  const doneKm = km(input.doneKm);
  const totalKm = km(input.totalKm) > 0 ? km(input.totalKm) : null;
  const percent = totalKm ? Math.max(0, Math.min(100, Math.round((doneKm / totalKm) * 100))) : 0;

  const upToToday = input.mileage.filter((point) => readDayKey(point.currentDate) && readDayKey(point.currentDate) <= input.todayKey);
  const lastWeek = upToToday.reduce((sum, point) => sum + km(point.comparisonDistanceKm), 0);
  const thisWeek = upToToday.reduce((sum, point) => sum + km(point.currentDistanceKm), 0);
  const deltaKm = lastWeek > 0 ? Math.round((thisWeek - lastWeek) * 10) / 10 : null;

  let compareText = '';
  if (deltaKm !== null) {
    compareText = deltaKm === 0
      ? t('Same as last week')
      : deltaKm > 0
        ? t('{km} km more than last week', { km: oneDecimal(deltaKm) })
        : t('{km} km less than last week', { km: oneDecimal(-deltaKm) });
  }

  return {
    doneKm,
    totalKm,
    percent,
    deltaKm,
    // Past the plan, "72 of 29" reads as a typo: "72 ק"מ · תוכננו 29".
    volumeText: !totalKm ? t('{done} km this week', { done: oneDecimal(doneKm) })
      : input.totalIsTarget
        ? (doneKm > totalKm ? t('{done} km · target {target}', { done: oneDecimal(doneKm), target: oneDecimal(totalKm) })
          : t('{done} of {target} km target', { done: oneDecimal(doneKm), target: oneDecimal(totalKm) }))
        : doneKm > totalKm ? t('{done} km · {planned} planned', { done: oneDecimal(doneKm), planned: oneDecimal(totalKm) })
          : t('{done} of {total} km planned', { done: oneDecimal(doneKm), total: oneDecimal(totalKm) }),
    compareText,
  };
}

/** Time-of-day greeting; the name is optional. */
export function buildGreeting(now: Date, firstName: string): string {
  const hour = now.getHours();
  const base = hour >= 5 && hour < 12 ? t('Good morning') : hour >= 12 && hour < 17 ? t('Good afternoon') : hour >= 17 && hour < 22 ? t('Good evening') : t('Good night');
  return firstName ? t('{greeting}, {name}', { greeting: base, name: firstName }) : base;
}

/** "Wednesday · 21 October" for the eyebrow above the greeting. */
export function formatHomeDate(now: Date): string {
  const weekday = now.toLocaleDateString(getLocale(), { weekday: 'long' });
  const rest = now.toLocaleDateString(getLocale(), { day: 'numeric', month: 'long' });
  return `${weekday} · ${rest}`;
}


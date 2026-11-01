// Pure helpers for the goals timeline (api/goals.ts). No React, so they run under `node --test`.
import type { GoalItemDto, GoalPriority } from '../api/goals';
import type { GlassTone } from '../components/glass/glass-utils.ts';
import { t, tn } from '../i18n/i18n.ts';
import { formatAppDate, formatPace } from './formatters.ts';

const PRIORITIES: readonly GoalPriority[] = ['A', 'B', 'C'];

export function normalizeGoalPriority(value: unknown): GoalPriority {
  return PRIORITIES.includes(value as GoalPriority) ? (value as GoalPriority) : 'C';
}

/** A drives the paces, B is an important race, C a training race. */
export function goalPriorityTone(priority: GoalPriority): GlassTone {
  return priority === 'A' ? 'brand' : priority === 'B' ? 'planned' : 'neutral';
}

export function goalPriorityHint(priority: GoalPriority): string {
  if (priority === 'A') return t('Main goal: your paces are planned for it');
  if (priority === 'B') return t('Important race');
  return t('Training race');
}

/** Upcoming goals first by date, then the past ones, newest first. Items without a valid date go last. */
export function sortGoalsForTimeline(items: readonly GoalItemDto[]): GoalItemDto[] {
  const valid = (item: GoalItemDto) => /^\d{4}-\d{2}-\d{2}/.test(item.date ?? '');
  const upcoming = items.filter((item) => valid(item) && !item.isPast).sort((a, b) => a.date.localeCompare(b.date));
  const past = items.filter((item) => valid(item) && item.isPast).sort((a, b) => b.date.localeCompare(a.date));
  return [...upcoming, ...past, ...items.filter((item) => !valid(item))];
}

/** "21.1 km"; null without a distance. */
export function formatGoalDistance(distanceKm: number | null | undefined): string | null {
  if (typeof distanceKm !== 'number' || !Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  return t('{km} km', { km: String(Math.round(distanceKm * 10) / 10) });
}

/** The facts under a goal's name, e.g. "12.10.2026 · 10 km · target 45:00". */
export function describeGoalFacts(item: GoalItemDto): string[] {
  const facts = [formatAppDate(item.date)];
  const distance = formatGoalDistance(item.distanceKm);
  if (distance) facts.push(distance);
  if (item.targetTime) facts.push(t('Target {time}', { time: item.targetTime }));
  return facts.filter(Boolean);
}

/** The Home card shows one goal: the nearest one still ahead (today counts). Null when none is ahead. */
export function pickNearestGoal(items: readonly GoalItemDto[]): GoalItemDto | null {
  return sortGoalsForTimeline(items).find((item) => !item.isPast && typeof item.daysUntil === 'number' && item.daysUntil >= 0) ?? null;
}

export type GoalCountdownParts = { value: string; unit: string; today: boolean };

/** The big number on the Home goal card: days up to three weeks, then whole weeks; "Today" on the day. */
export function goalCountdownParts(daysUntil: number): GoalCountdownParts {
  if (daysUntil <= 0) return { value: t('Today'), unit: '', today: true };
  if (daysUntil === 1) return { value: '1', unit: t('day left'), today: false };
  if (daysUntil <= 21) return { value: String(daysUntil), unit: t('days left'), today: false };
  return { value: String(Math.floor(daysUntil / 7)), unit: t('weeks left'), today: false };
}

/**
 * The goal row's countdown: "in 11 weeks and 3 days", "in 2 weeks", under a week "in 5 days" / "tomorrow" / "today";
 * a past goal says how long ago it was.
 */
export function describeGoalCountdown(daysUntil: number): string {
  if (!Number.isFinite(daysUntil)) return '';
  if (daysUntil === 0) return t('today');
  if (daysUntil === 1) return t('tomorrow');
  if (daysUntil < 0) return daysUntil === -1 ? t('yesterday') : tn(-daysUntil, '{count} day ago', '{count} days ago');
  if (daysUntil < 7) return tn(daysUntil, 'in {count} day', 'in {count} days');
  const weeks = tn(Math.floor(daysUntil / 7), 'in {count} week', 'in {count} weeks');
  const days = daysUntil % 7;
  return days === 0 ? weeks : `${weeks} ${tn(days, 'and {count} day', 'and {count} days')}`;
}

/** Target pace from the target time over the distance, e.g. "4:30 /km"; null without both. */
export function goalTargetPace(item: GoalItemDto): string | null {
  const seconds = item.targetTimeSeconds;
  const km = item.distanceKm;
  if (typeof seconds !== 'number' || seconds <= 0 || typeof km !== 'number' || km <= 0) return null;
  return formatPace(seconds / km);
}

export type GoalHorizonTick = {
  /** Share of the line from the start (the day the goal was set) to the flag. */
  at: number;
  passed: boolean;
  /** A day of the last week (small gold tick) rather than a week. */
  day: boolean;
};

export type GoalHorizon = {
  /** "11 weeks to the race", "12 days to the race", "Race day. Good luck!" */
  text: string;
  /** Where today's dot sits on the line, 0 (the day the goal was set) to 1 (the flag). */
  progress: number;
  ticks: GoalHorizonTick[];
  today: boolean;
};

/** The last week keeps a fixed fifth of the line by the flag, split into its seven days. */
const HORIZON_FINAL_WEEK = 0.2;
/** Over half a year of weeks, a tick every two weeks keeps the line calm. */
const HORIZON_MAX_WEEK_TICKS = 26;

/** Days from the day the goal was set to the goal day; a goal without its set day starts today. */
export function goalSpanDays(goal: Pick<GoalItemDto, 'date' | 'daysUntil' | 'startDate'>): number {
  const start = Date.parse(`${goal.startDate ?? ''}T00:00:00Z`);
  const end = Date.parse(`${goal.date}T00:00:00Z`);
  const span = Number.isFinite(start) && Number.isFinite(end) ? Math.round((end - start) / 86_400_000) : goal.daysUntil;
  return Math.max(goal.daysUntil, span, 0);
}

/**
 * The Home goal card's horizon line. The ticks are fixed from the day the goal was set, and today's dot
 * moves along them toward the flag. Weeks count back from the race, so a tick is passed exactly when the
 * week count drops. The last week is its own zone by the flag with a tick per day, there from day one.
 * A goal set under two weeks ahead is days only. The text is the countdown: days up to three weeks, then
 * whole weeks.
 */
export function goalHorizon(daysUntil: number, totalDays: number): GoalHorizon {
  const total = Math.max(totalDays, daysUntil, 1);
  const elapsed = Math.max(0, total - daysUntil);
  const ticks: Omit<GoalHorizonTick, 'passed'>[] = [];
  let at: (day: number) => number;
  if (total < 14) {
    at = (day) => day / total;
    for (let day = 1; day < total; day += 1) ticks.push({ at: at(day), day: true });
  } else {
    const lead = total - 7;
    at = (day) => (day <= lead ? (day / lead) * (1 - HORIZON_FINAL_WEEK) : 1 - HORIZON_FINAL_WEEK + ((day - lead) / 7) * HORIZON_FINAL_WEEK);
    const step = Math.ceil(lead / 7) > HORIZON_MAX_WEEK_TICKS ? 14 : 7;
    for (let day = lead - step; day >= 3; day -= step) ticks.unshift({ at: at(day), day: false });
    ticks.push({ at: at(lead), day: false });
    for (let day = lead + 1; day < total; day += 1) ticks.push({ at: at(day), day: true });
  }
  const passedAt = at(elapsed);
  const horizon = { progress: Math.min(1, passedAt), ticks: ticks.map((tick) => ({ ...tick, passed: tick.at <= passedAt })) };
  if (daysUntil <= 0) return { text: t('Race day. Good luck!'), ...horizon, progress: 1, today: true };
  if (daysUntil <= 21) return { text: tn(daysUntil, 'One day to the race', '{count} days to the race'), ...horizon, today: false };
  const weeks = Math.floor(daysUntil / 7);
  return { text: tn(weeks, 'One week to the race', '{count} weeks to the race'), ...horizon, today: false };
}

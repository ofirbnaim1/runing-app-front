// Pure helpers for the Home "Goal & records" row: the race countdown in whole days (no clock, so
// nothing ticks) and the one-line summary shown while the row is collapsed.
import { t, tn } from '../i18n/i18n.ts';
import { daysBetween, readDayKey, toTodayKey } from './homeToday.ts';

export type GoalCountdown = {
  status: 'none' | 'invalid' | 'upcoming' | 'today' | 'passed';
  /** Whole days until the goal day (0 on the day); null without a valid date. */
  days: number | null;
  /** "23 days to go", "Tomorrow", "Today", "Goal date passed"; '' without a valid date. */
  text: string;
};

/** Countdown to the goal day in calendar days, worked out from `now` when the screen renders. */
export function buildGoalCountdown(goalDate: string | null | undefined, now: Date = new Date()): GoalCountdown {
  if (!(goalDate ?? '').trim()) return { status: 'none', days: null, text: '' };
  const goalKey = readDayKey(goalDate);
  if (!goalKey) return { status: 'invalid', days: null, text: '' };

  const days = daysBetween(toTodayKey(now), goalKey);
  if (days < 0) return { status: 'passed', days, text: t('Goal date passed') };
  if (days === 0) return { status: 'today', days, text: t('Today') };
  if (days === 1) return { status: 'upcoming', days, text: t('Tomorrow') };
  return { status: 'upcoming', days, text: t('{count} days to go', { count: days }) };
}

export type GoalRowInput = {
  goalName?: string | null;
  countdown: GoalCountdown;
  personalBestCount: number;
};

/** Collapsed-row summary, e.g. "Berlin Marathon · 23 days to go", "2 personal bests" or "Set a goal". */
export function summarizeGoalRow({ goalName, countdown, personalBestCount }: GoalRowInput): string {
  const name = goalName?.trim() || '';
  const goal = [name, countdown.text].filter(Boolean).join(' · ');
  if (goal) return goal;
  if (personalBestCount > 0) return tn(personalBestCount, '{count} personal best', '{count} personal bests');
  return t('Set a goal');
}

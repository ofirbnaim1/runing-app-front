import { formatRaceTime } from '../../utils/me.ts';

/** The athlete's nearest goal as the board reads it (the server's nearestGoal). */
export type BoardGoal = {
  name?: string | null;
  date?: string | null;
  distanceKm?: number | null;
  targetTimeSeconds?: number | null;
};

export type BoardGoalView = {
  name: string;
  /** "1:45:00", or '' without a target time. */
  time: string;
  /** The target's average pace in seconds per km, or null without a time or a distance. */
  paceSecondsPerKm: number | null;
};

/**
 * Under the athlete's name on the board: the goal still ahead (today counts), its target time and the average
 * pace that time means over the race distance, so the coach schedules against it (2026-12-18). Null when none.
 */
export function describeBoardGoal(goal: BoardGoal | null | undefined, todayIso: string): BoardGoalView | null {
  const name = (goal?.name ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((goal?.date ?? '').trim());
  if (!name || !match) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(todayIso) && `${match[1]}-${match[2]}-${match[3]}` < todayIso) return null;
  const seconds = goal?.targetTimeSeconds ?? null;
  const km = goal?.distanceKm ?? null;
  const hasTime = seconds != null && Number.isFinite(seconds) && seconds > 0;
  const paceSecondsPerKm = hasTime && km != null && Number.isFinite(km) && km > 0 ? seconds / km : null;
  return { name, time: hasTime ? formatRaceTime(seconds) : '', paceSecondsPerKm };
}

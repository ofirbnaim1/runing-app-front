// The road to the race: which race tips are behind, which one is now, which are ahead. Pure, no React.
import { RACE_STEPS, type Tip } from './tips-content.ts';

/** The road shows from a week before the race, with the first race tip; before that the page is the topics only. */
export const ROAD_WINDOW_DAYS = 7;

export type RoadStepState = 'done' | 'now' | 'next';
export type RoadStep = { tip: Tip; days: number; state: RoadStepState };
export type RaceRoad = { name: string; daysLeft: number; steps: RoadStep[] };

type RoadGoal = { name?: string | null; daysUntil?: number | null; isPast?: boolean | null };

/**
 * Null when no race is near. "now" is the last step already reached (7 days before stays "now" until 3 days
 * before takes over); the steps before it are done and the ones after it are ahead.
 */
export function raceRoad(goal: RoadGoal | null | undefined, steps: readonly Tip[] = RACE_STEPS): RaceRoad | null {
  const daysLeft = goal?.daysUntil;
  if (!goal || goal.isPast || typeof daysLeft !== 'number' || daysLeft < 0 || daysLeft > ROAD_WINDOW_DAYS) return null;
  const reached = steps.filter((tip) => (tip.daysBefore ?? 0) >= daysLeft);
  const now = reached[reached.length - 1] ?? null;
  return {
    name: goal.name?.trim() || 'המירוץ שלך',
    daysLeft,
    steps: steps.map((tip) => {
      const days = tip.daysBefore ?? 0;
      return { tip, days, state: tip === now ? 'now' : days > daysLeft ? 'done' : 'next' };
    }),
  };
}

/** "היום" / "מחר" / "עוד יומיים" / "עוד 5 ימים". */
export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft <= 0) return 'היום';
  if (daysLeft === 1) return 'מחר';
  if (daysLeft === 2) return 'עוד יומיים';
  return `עוד ${daysLeft} ימים`;
}

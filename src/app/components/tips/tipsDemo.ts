// TEMPORARY (owner, 2026-12-14): "pretend I have a race in 7 days so I can play with it".
// No race is written anywhere: the owner's own account alone sees a nameless race on this date, in the road on
// Home and on the tips page, and the backend sends him the race-week push for it (TipsAudience.DemoRaceDate).
// A real race inside the window wins. Remove with the backend's demo when he opens the corner or says he is done.
import { isTipsAudience } from '../../utils/tipsAccess.ts';
import { raceRoad, type RaceRoad } from './tips-road.ts';

export const DEMO_RACE_DATE = '2026-12-21';

type Goal = { name?: string | null; daysUntil?: number | null; isPast?: boolean | null };

/** Whole days from the local day of "now" to the demo date; negative once it passed. */
export function demoDaysLeft(now: Date = new Date(), date: string = DEMO_RACE_DATE): number {
  const [year, month, day] = date.split('-').map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

/** The road of the athlete's nearest goal; for the owner, the demo race when no real one is that near. */
export function roadFor(goal: Goal | null | undefined, email: string | null | undefined, now: Date = new Date(), owner: boolean = isTipsAudience(email, false)): RaceRoad | null {
  return raceRoad(goal) ?? (owner ? raceRoad({ name: '', daysUntil: demoDaysLeft(now) }) : null);
}

import { normalizeWorkoutType } from '../planning/workout-code.ts';

/**
 * Hills the proposal may give (the coach's rule, r-hills 2026-11-29): short climbs only, up to 90 seconds.
 * Longer hills (3 minutes) stay only when the coach picks them himself. The Library's own rule already keeps
 * every climb to 1 minute or 250 m (2026-11-28); this guards the proposal if a longer one is added.
 */
export const HILL_CLIMB_MAX_SECONDS = 90;

/** Uphill pace for a climb written as a distance: about 3.5 m/s. */
const UPHILL_METERS_PER_SECOND = 3.5;

/** Seconds of the longest climb in a hills code ("HILL·8×(45s@fast+75s↓)" → 45, "HILL·6×(300@5K+…)" → 86). */
export function longestClimbSeconds(code: string | null | undefined): number {
  let longest = 0;
  // A climb is a length with an effort after it: "45s@fast", "1m@fast", "300@5K", "0.4K@5K"; rests have no "@".
  for (const match of (code ?? '').matchAll(/(\d+(?:\.\d+)?)\s*(s|m|K)?\s*@/g)) {
    const value = Number(match[1]);
    const unit = match[2];
    const seconds = unit === 's' ? value : unit === 'm' ? value * 60 : (unit === 'K' ? value * 1000 : value) / UPHILL_METERS_PER_SECOND;
    longest = Math.max(longest, seconds);
  }
  return longest;
}

/** A template the proposal may give: anything that is not hills, or hills of short climbs. */
export function proposalMayGive(template: { workoutType: string; code: string }): boolean {
  if (normalizeWorkoutType(template.workoutType) !== 'hills') return true;
  return longestClimbSeconds(template.code) <= HILL_CLIMB_MAX_SECONDS;
}

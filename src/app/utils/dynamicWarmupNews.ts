// The one-time Home window that introduces the dynamic warm-up: who sees it and which workout it opens. Pure, no React.
import type { AthleteWorkoutListItemDto } from '../api/contracts.ts';
import { readDayKey } from './homeToday.ts';

/** Set once the athlete pressed through to the workout; the window never shows again on this device. */
// v2: the owner pressed the first window on his phone (2026-11-26); the new key shows the turnable figure once more.
export const NEWS_KEY = 'rc.dynamicWarmup.news.v2';

/** The drill the window shows. */
export const NEWS_DRILL = 'askip';

/** FNV-1a (32 bit) of the lowercased email: the accounts stay out of the bundle as plain text. */
export function emailHash(email: string): string {
  let hash = 0x811c9dc5;
  for (const char of email.trim().toLowerCase()) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** For now only the owner's athlete account sees the window (2026-11-26); everyone gets it later. */
const AUDIENCE = new Set(['be281d81']);

export function isNewsAudience(email: string | null | undefined): boolean {
  return Boolean(email) && AUDIENCE.has(emailHash(email!));
}

/** The planned workouts from today on that are not done yet, nearest first: where the window may lead. */
export function upcomingPlannedIds(items: ReadonlyArray<AthleteWorkoutListItemDto>, todayKey: string, limit = 5): string[] {
  return items
    .filter((item) => item.type === 'planned' && item.status !== 'completed' && item.assignedWorkoutId && readDayKey(item.scheduledDate) >= todayKey)
    .sort((a, b) => readDayKey(a.scheduledDate).localeCompare(readDayKey(b.scheduledDate)))
    .slice(0, limit)
    .map((item) => item.assignedWorkoutId!);
}

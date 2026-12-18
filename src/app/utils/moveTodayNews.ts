// The one-time Home window that introduces "move to today": who sees it and when. Pure, no React.
import { readFlag, writeFlag } from './appMove.ts';
import { NEWS_KEY as DYNAMIC_WARMUP_NEWS_KEY } from './dynamicWarmupNews.ts';

/** Set once the athlete pressed through to the workouts; the window never shows again on this device. */
export const MOVE_TODAY_NEWS_KEY = 'rc.move-today.news.v1';

/** The short code the animation moves (a real hard-session code shape, short enough for a chip). */
export const MOVE_TODAY_NEWS_CODE = 'INTV·6×1K';

export function markMoveTodayNewsSeen(): void {
  writeFlag(MOVE_TODAY_NEWS_KEY);
}

/**
 * Never two news windows together: the strength window comes first, then the dynamic warm-up one (it is seen once its
 * flag is set), and this one shows on a later visit.
 */
export function isMoveTodayNewsDue(
  clubId: string | null | undefined,
  strengthNewsDue: boolean,
  seen: boolean = readFlag(MOVE_TODAY_NEWS_KEY),
  dynamicWarmupSeen: boolean = readFlag(DYNAMIC_WARMUP_NEWS_KEY),
): boolean {
  return Boolean(clubId) && !seen && !strengthNewsDue && dynamicWarmupSeen;
}

/** Which column (Sunday = 0) the animated chip starts in: a day before today, or a later one when today opens the week. */
export function newsFromIndex(todayIndex: number): number {
  if (todayIndex >= 2) return todayIndex - 2;
  if (todayIndex === 1) return 0;
  return 3;
}

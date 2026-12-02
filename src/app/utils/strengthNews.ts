// The one-time Home window that introduces the strength workouts: who sees it and what it says. Pure, no React.
import { readFlag } from './appMove.ts';
import { isStrengthAudience } from './strengthAccess.ts';
import { STRENGTH_WORKOUTS, TOTAL_EXERCISES } from '../components/strength/strength-workouts.ts';

/** Set once the athlete pressed through to the library; the window never shows again on this device. */
export const STRENGTH_NEWS_KEY = 'rc.strength.news.v1';

/** The exercise the window shows. */
export const STRENGTH_NEWS_EXERCISE = 'goblet';

export function isStrengthNewsDue(athleteEmail: string | null | undefined, clubId: string | null | undefined): boolean {
  return Boolean(clubId) && isStrengthAudience(athleteEmail) && !readFlag(STRENGTH_NEWS_KEY);
}

export function strengthNewsText(): string {
  return `הוספתי לאפליקציה ${STRENGTH_WORKOUTS.length} אימוני כוח לרצים, עם ${TOTAL_EXERCISES} תרגילים בשלוש רמות: בסיס, כוח וכוח מתפרץ. כל תרגיל מודגם בתנועה, ואפשר לסובב את הדמות ולראות אותו מכל כיוון`;
}

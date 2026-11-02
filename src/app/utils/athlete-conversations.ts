// Pure helpers for the "שיחות" tab of the coach's athlete page: this athlete's threads out of the coach inbox.
import type { CoachConversationDto } from '../api/contracts';
import {
  DEFAULT_WORKOUT_TYPE_PREFIX,
  LEGACY_TYPE_PREFIXES,
  inferWorkoutTypeFromName,
  type WorkoutTypeValue,
} from '../components/planning/workout-code.ts';
import { conversationTitle } from './conversations.ts';

const sameEmail = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase();

/** Only this athlete's threads that have messages, newest message first (read or not; unread shows as a badge). */
export function athleteThreads(items: ReadonlyArray<CoachConversationDto>, athleteEmail: string): CoachConversationDto[] {
  return items
    .filter((item) => sameEmail(item.athleteEmail, athleteEmail) && (item.commentCount > 0 || item.unreadCount > 0 || Boolean(item.lastMessage?.preview)))
    .sort((left, right) => (right.lastActivityAt || '').localeCompare(left.lastActivityAt || ''));
}

/** Number of threads with unread messages: the badge on the tab. */
export function unreadThreadCount(items: ReadonlyArray<CoachConversationDto>): number {
  return items.filter((item) => item.unreadCount > 0).length;
}

/** The thread a desktop pane opens first: the newest unread one, else the newest. */
export function defaultThread(sorted: ReadonlyArray<CoachConversationDto>): CoachConversationDto | null {
  return sorted.find((item) => item.unreadCount > 0) ?? sorted[0] ?? null;
}

const PREFIX_TYPE: ReadonlyMap<string, WorkoutTypeValue> = new Map<string, WorkoutTypeValue>([
  ...(Object.entries(DEFAULT_WORKOUT_TYPE_PREFIX) as Array<[WorkoutTypeValue, string]>).filter(([, prefix]) => prefix).map(([type, prefix]) => [prefix, type] as [string, WorkoutTypeValue]),
  ...(Object.entries(LEGACY_TYPE_PREFIXES) as Array<[string, WorkoutTypeValue]>),
]);

/** The workout type behind a title: its code prefix ("INTV·5×1.5K") first, else guessed from the words; 'other' when unknown. */
export function threadWorkoutType(title: string | null | undefined): WorkoutTypeValue {
  const head = (title ?? '').split(/[·\s]/)[0]?.toUpperCase() ?? '';
  return PREFIX_TYPE.get(head) ?? inferWorkoutTypeFromName(title) ?? 'other';
}

/** One letter for the avatar: the code's first letter, or a chat bubble stand-in "•" for an unnamed run. */
export function threadInitial(item: Pick<CoachConversationDto, 'workoutTitle'>): string {
  const title = item.workoutTitle?.trim();
  return title ? Array.from(title)[0].toUpperCase() : '•';
}

export { conversationTitle };

const WEEKDAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

/** "2026-11-01" -> "א׳ 1.11": weekday letter and day.month, no year. */
export function threadDayLabel(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!match) return '';
  const [, year, month, day] = match;
  const weekday = new Date(Number(year), Number(month) - 1, Number(day)).getDay();
  return `${WEEKDAY_LETTERS[weekday]} ${Number(day)}.${Number(month)}`;
}

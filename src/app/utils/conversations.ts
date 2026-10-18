// Pure helpers for the coach conversations inbox ("שיחות"). No React, so they run under `node --test`.
import type { CoachConversationItemDto, WorkoutThreadKind } from '../api/contracts';
import { withBackNavigation } from '../navigation/backNavigation.ts';
import { t } from '../i18n/i18n.ts';

/** The one screen of the inbox; the top-bar icon and every "new message" link open it. */
export const CONVERSATIONS_PATH = '/planning/conversations';

/** Fired on window when a conversation was read or answered, so the top-bar counter refreshes at once. */
export const CONVERSATIONS_CHANGED_EVENT = 'rc:conversations-changed';

export type ConversationRef = { athleteEmail: string; kind: WorkoutThreadKind; id: string };

const isKind = (value: string | null | undefined): value is WorkoutThreadKind => value === 'assignment' || value === 'activity';

/**
 * A link that opens the inbox with one conversation open:
 * `/planning/conversations?athleteEmail=<email>&kind=assignment|activity&id=<assignedWorkoutId|activityId>`.
 * Without a ref it is the plain inbox.
 */
export function buildConversationUrl(ref?: Partial<ConversationRef> | null): string {
  const athleteEmail = ref?.athleteEmail?.trim() || '';
  const id = ref?.id?.trim() || '';
  if (!athleteEmail || !id || !isKind(ref?.kind)) return CONVERSATIONS_PATH;
  const params = new URLSearchParams({ athleteEmail, kind: ref.kind, id });
  return `${CONVERSATIONS_PATH}?${params.toString()}`;
}

/** Reads the conversation a link asks for; null when any part is missing or the kind is unknown. */
export function parseConversationRef(search: string | URLSearchParams): ConversationRef | null {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const athleteEmail = params.get('athleteEmail')?.trim() || '';
  const id = params.get('id')?.trim() || '';
  const kind = params.get('kind');
  if (!athleteEmail || !id || !isKind(kind)) return null;
  return { athleteEmail, kind, id };
}

export const refOf = (item: CoachConversationItemDto): ConversationRef => ({ athleteEmail: item.athleteEmail, kind: item.kind, id: item.workoutId });

export function sameConversation(left: ConversationRef | null | undefined, right: ConversationRef | null | undefined): boolean {
  if (!left || !right) return false;
  return left.kind === right.kind && left.id === right.id && left.athleteEmail.trim().toLowerCase() === right.athleteEmail.trim().toLowerCase();
}

/** Unread first, then the newest activity first. Does not change the input. */
export function sortConversations(items: ReadonlyArray<CoachConversationItemDto>): CoachConversationItemDto[] {
  return [...items].sort((left, right) => {
    const unread = Number(right.unreadCount > 0) - Number(left.unreadCount > 0);
    if (unread !== 0) return unread;
    return (right.lastActivityAt || '').localeCompare(left.lastActivityAt || '');
  });
}

/** A number safe for a badge: whole, never negative. */
export function normalizeUnread(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function countUnreadConversations(items: ReadonlyArray<CoachConversationItemDto>): number {
  return items.filter((item) => item.unreadCount > 0).length;
}

/** The workout the conversation is about; an unnamed run is "לא מתוכנן" (one label, no second tag). */
export function conversationTitle(item: Pick<CoachConversationItemDto, 'workoutTitle'>): string {
  return item.workoutTitle?.trim() || t('Unplanned');
}

/** What a row shows after the last message: "את/ה: " when the coach wrote it. */
export function lastMessageText(item: Pick<CoachConversationItemDto, 'lastMessage'>): string {
  const preview = item.lastMessage?.preview?.trim() || '';
  return item.lastMessage?.authorRole === 'coach' ? t('You wrote: {text}', { text: preview }) : preview;
}

/** The route (path + state) of the run or planned workout a conversation is about. */
export function workoutRouteFor(item: CoachConversationItemDto, back: { to: string; label: string }) {
  const base = { athleteEmail: item.athleteEmail, workoutTitle: item.workoutTitle?.trim() || null };
  if (item.kind === 'activity') {
    return { to: `/workout/${encodeURIComponent(item.workoutId)}`, state: withBackNavigation({ ...base, source: 'coach-conversations' }, back) };
  }
  return { to: `/workouts/scheduled/${encodeURIComponent(item.workoutId)}`, state: withBackNavigation({ ...base, source: 'coach-conversations' }, back) };
}

/** Marks one row read in a list (after the thread was opened). */
export function markRowRead(items: ReadonlyArray<CoachConversationItemDto>, ref: ConversationRef): CoachConversationItemDto[] {
  return items.map((item) => (sameConversation(refOf(item), ref) && item.unreadCount > 0 ? { ...item, unreadCount: 0 } : item));
}

export function announceConversationsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CONVERSATIONS_CHANGED_EVENT));
}

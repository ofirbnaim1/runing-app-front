// Pure helpers for the coach conversations inbox ("שיחות"). No React, so they run under `node --test`.
import type { CoachConversationDto, WorkoutThreadKind } from '../api/contracts';
import { withBackNavigation } from '../navigation/backNavigation.ts';
import { t } from '../i18n/i18n.ts';
import { formatRpeLabel } from './athleteFeedback.ts';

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

export const refOf = (item: CoachConversationDto): ConversationRef => ({ athleteEmail: item.athleteEmail, kind: item.kind, id: item.workoutId });

export function sameConversation(left: ConversationRef | null | undefined, right: ConversationRef | null | undefined): boolean {
  if (!left || !right) return false;
  return left.kind === right.kind && left.id === right.id && left.athleteEmail.trim().toLowerCase() === right.athleteEmail.trim().toLowerCase();
}

/** Unread first, then the newest activity first. Does not change the input. */
export function sortConversations(items: ReadonlyArray<CoachConversationDto>): CoachConversationDto[] {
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

export function countUnreadConversations(items: ReadonlyArray<CoachConversationDto>): number {
  return items.filter((item) => item.unreadCount > 0).length;
}

/** The workout the conversation is about; an unnamed run is "לא מתוכנן" (one label, no second tag). */
export function conversationTitle(item: Pick<CoachConversationDto, 'workoutTitle'>): string {
  return item.workoutTitle?.trim() || t('Unplanned');
}

/** The run feedback card as a row line: "משוב: ⚠️ <note>", or the RPE when there is no note. */
function feedbackPreview(last: NonNullable<CoachConversationDto['lastMessage']>): string | null {
  if (last.feedbackRpe == null) return null;
  const text = last.preview?.trim() || formatRpeLabel(last.feedbackRpe);
  return t('Feedback: {text}', { text: last.feedbackPain ? `⚠️ ${text}` : text });
}

/** What a row shows after the last message: "את/ה: " when the coach wrote it. */
export function lastMessageText(item: Pick<CoachConversationDto, 'lastMessage'>): string {
  const feedback = item.lastMessage ? feedbackPreview(item.lastMessage) : null;
  if (feedback) return feedback;
  const preview = item.lastMessage?.preview?.trim() || '';
  return item.lastMessage?.authorRole === 'coach' ? t('You wrote: {text}', { text: preview }) : preview;
}

/** The run behind a conversation: the thread's own run, or the run that executed the planned workout; null before it is run. */
function executedRunId(item: Pick<CoachConversationDto, 'kind' | 'workoutId' | 'activityId'>): string | null {
  return item.kind === 'activity' ? item.workoutId : item.activityId?.trim() || null;
}

/** The route (path + state) of the run, or of the planned workout before it is run, a conversation is about. */
export function workoutRouteFor(item: CoachConversationDto, back: { to: string; label: string }) {
  const base = { athleteEmail: item.athleteEmail, workoutTitle: item.workoutTitle?.trim() || null };
  const run = executedRunId(item);
  if (run) {
    return { to: `/workout/${encodeURIComponent(run)}`, state: withBackNavigation({ ...base, source: 'coach-conversations' }, back) };
  }
  return { to: `/workouts/scheduled/${encodeURIComponent(item.workoutId)}`, state: withBackNavigation({ ...base, source: 'coach-conversations' }, back) };
}

/** Marks one row read in a list (after the thread was opened). */
export function markRowRead(items: ReadonlyArray<CoachConversationDto>, ref: ConversationRef): CoachConversationDto[] {
  return items.map((item) => (sameConversation(refOf(item), ref) && item.unreadCount > 0 ? { ...item, unreadCount: 0 } : item));
}

export function announceConversationsChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CONVERSATIONS_CHANGED_EVENT));
}

// ---- the athlete's Messages tab ----------------------------------------------------------------

/** What the server writes as the preview of a message that is only an image (old and new wording). */
const IMAGE_PREVIEWS = new Set(['תמונה', 'צילום מסך']);

/** The athlete's row text: "📷 תמונה" for an image, "את/ה: " before the athlete's own last message. */
export function athleteLastMessageText(item: Pick<CoachConversationDto, 'lastMessage'>): string {
  const feedback = item.lastMessage ? feedbackPreview(item.lastMessage) : null;
  if (feedback) return t('You wrote: {text}', { text: feedback });
  const raw = item.lastMessage?.preview?.trim() || '';
  const preview = IMAGE_PREVIEWS.has(raw) ? `📷 ${t('A photo')}` : raw;
  return item.lastMessage?.authorRole === 'athlete' ? t('You wrote: {text}', { text: preview }) : preview;
}

const pad2 = (value: number) => String(value).padStart(2, '0');

/** WhatsApp-style time on a row: 14:05 today, "Yesterday", then 24.10 (24.10.25 in another year). */
export function formatChatTime(value: string | null | undefined, now: Date = new Date()): string {
  const time = Date.parse((value ?? '').trim());
  if (Number.isNaN(time)) return '';
  const at = new Date(time);
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days <= 0) return `${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  if (days === 1) return t('Yesterday');
  const dayMonth = `${at.getDate()}.${at.getMonth() + 1}`;
  return at.getFullYear() === now.getFullYear() ? dayMonth : `${dayMonth}.${String(at.getFullYear()).slice(-2)}`;
}

/** Rows whose workout name has the search words (case-insensitive); an empty search keeps all. */
export function filterConversationsByWorkout<T extends Pick<CoachConversationDto, 'workoutTitle'>>(items: ReadonlyArray<T>, query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...items];
  return items.filter((item) => conversationTitle(item).toLowerCase().includes(needle));
}

/** The athlete's own route to the run or planned workout a conversation is about. */
export function athleteWorkoutRoute(item: Pick<CoachConversationDto, 'kind' | 'workoutId' | 'workoutTitle' | 'activityId'>, back: { to: string; label: string }) {
  const state = withBackNavigation({ workoutTitle: item.workoutTitle?.trim() || null, source: 'messages' }, back);
  const run = executedRunId(item);
  return run
    ? { to: `/workout/${encodeURIComponent(run)}`, state }
    : { to: `/workouts/scheduled/${encodeURIComponent(item.workoutId)}`, state };
}

/** Unread messages across the athlete's threads (the Messages tab number); a thread with no count still counts as one. */
export function countUnreadMessages(items: ReadonlyArray<{ unreadCount?: number | null }>): number {
  return items.reduce((sum, item) => sum + Math.max(1, normalizeUnread(item.unreadCount)), 0);
}

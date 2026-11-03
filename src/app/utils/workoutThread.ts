// Pure helpers for the workout conversation (coach <-> athlete). No React, so they run under `node --test`.
import { getLocale, t, tk } from '../i18n/i18n.ts';
import type { WorkoutCommentDto, WorkoutCommentReactionDto, WorkoutCommentReplyDto, WorkoutThreadUnreadItemDto } from '../api/contracts';

/** Same limits as the backend. */
export const COMMENT_MAX = 1000;
export const COMMENT_NEAR_LIMIT = 900;
export const COMMENT_EDIT_WINDOW_MS = 15 * 60 * 1000;
/** Messages from one author closer together than this share one name header. */
const GROUP_GAP_MS = 5 * 60 * 1000;

export type MessageStatus = 'sending' | 'failed';

/** A comment as shown: the server's, or one that is still being sent / failed to send. */
export type ThreadMessage = WorkoutCommentDto & {
  /** Present only for a message the server has not confirmed yet. */
  status?: MessageStatus;
  /** Local id of an optimistic message; the server id replaces it once saved. */
  clientId?: string;
  /** Why a failed message failed, in words the user can read. */
  error?: string;
  /** Object URL of a screenshot that is still being sent (shown until the server's copy arrives). */
  localImageUrl?: string;
};

/** Quick replies for the coach: one tap fills the composer. English keys, translated when shown. */
export const COACH_QUICK_REPLIES: readonly string[] = [
  tk('Great job!'),
  tk("Let's talk"),
  tk('Rest well'),
  tk('How do the legs feel?'),
];

export function normalizeCommentText(text: string | null | undefined): string {
  return (text ?? '').trim();
}

export type CommentValidation = { ok: true; text: string } | { ok: false; error: string };

/** With an attached screenshot the text is optional. */
export function validateComment(text: string | null | undefined, hasImage = false): CommentValidation {
  const normalized = normalizeCommentText(text);
  if (!normalized && !hasImage) return { ok: false, error: t('Write a message first.') };
  if (normalized.length > COMMENT_MAX) return { ok: false, error: t('A message can be up to {max} characters.', { max: COMMENT_MAX }) };
  return { ok: true, text: normalized };
}

export function canSendComment(text: string | null | undefined, hasImage = false): boolean {
  return validateComment(text, hasImage).ok;
}

export type CommentImageState =
  | { kind: 'none' }
  | { kind: 'shown'; url: string }
  | { kind: 'expired' };

/**
 * What the bubble shows for a message's screenshot. The server says expired after 24 hours; a thread left
 * open past that moment flips on the client too, without a reload.
 */
export function commentImageState(message: Pick<ThreadMessage, 'image' | 'localImageUrl'>, now: Date): CommentImageState {
  if (message.localImageUrl) return { kind: 'shown', url: message.localImageUrl };
  const image = message.image;
  if (!image) return { kind: 'none' };
  const expiresAt = toTime(image.expiresAt);
  if (image.expired || !image.url || (expiresAt !== null && now.getTime() >= expiresAt)) return { kind: 'expired' };
  return { kind: 'shown', url: image.url };
}

function toTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/** Own, confirmed comment still inside the 15-minute edit window. */
export function canEditComment(message: ThreadMessage, now: Date): boolean {
  if (!message.isMine || message.status) return false;
  const until = toTime(message.canEditUntil);
  return until !== null && now.getTime() <= until;
}

/** Minutes left to edit, rounded up (for a hint); 0 when closed. */
export function editMinutesLeft(message: ThreadMessage, now: Date): number {
  const until = toTime(message.canEditUntil);
  if (until === null) return 0;
  return Math.max(0, Math.ceil((until - now.getTime()) / 60000));
}

function dayStart(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Short relative time: "just now", "5 minutes ago", "3 hours ago"; "yesterday 18:30" and a date with time
 * for older ones. Hebrew comes from Intl ("לפני 5 דקות", "אתמול").
 */
export function formatCommentTime(iso: string, now: Date): string {
  const time = toTime(iso);
  if (time === null) return '';
  const diff = now.getTime() - time;
  const locale = getLocale();
  const clock = new Intl.DateTimeFormat(locale === 'he-IL' ? 'he-IL' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(time);
  if (diff < 0 || diff < 60 * 1000) return t('Just now');
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (diff < 60 * 60 * 1000) return relative.format(-Math.floor(diff / 60000), 'minute');
  const days = Math.round((dayStart(now.getTime()) - dayStart(time)) / 86400000);
  if (days === 0) return relative.format(-Math.floor(diff / 3600000), 'hour');
  if (days === 1) return `${relative.format(-1, 'day')} ${clock}`;
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(time);
  return `${date} ${clock}`;
}

/** The clock time inside a bubble ("08:52"); the day separator above carries the date. */
export function formatCommentClock(iso: string): string {
  const time = toTime(iso);
  if (time === null) return '';
  return new Intl.DateTimeFormat(getLocale() === 'he-IL' ? 'he-IL' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(time);
}

/** The day separator between messages: "Today", "Yesterday", a weekday this week, then a date. */
export function formatCommentDay(iso: string, now: Date): string {
  const time = toTime(iso);
  if (time === null) return '';
  const days = Math.round((dayStart(now.getTime()) - dayStart(time)) / 86400000);
  if (days === 0) return t('Today');
  if (days === 1) return t('Yesterday');
  const locale = getLocale();
  if (days > 1 && days < 7) return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(time);
  const sameYear = new Date(time).getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(locale, sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' }).format(time);
}

/** Full date and time for the tooltip / screen readers. */
export function formatCommentFullTime(iso: string): string {
  const time = toTime(iso);
  if (time === null) return '';
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(time);
}

export type ThreadRow = {
  message: ThreadMessage;
  /** Show the author's name (a new author, or a gap since their last message). */
  showAuthor: boolean;
  /** This is the first unread message from the other side: draw the "New" divider above it. */
  showUnreadDivider: boolean;
  /** The first message of its calendar day: draw the day separator ("Today") above it. */
  startsDay: boolean;
  /** The last message of its group: the bubble carries the tail. */
  endsGroup: boolean;
};

/**
 * Rows for the list: groups consecutive messages of one author, and finds where the unread ones begin
 * (`unreadCount` of the other side's newest comments).
 */
export function buildThreadRows(messages: readonly ThreadMessage[], unreadCount: number): ThreadRow[] {
  let firstUnreadId: string | null = null;
  if (unreadCount > 0) {
    const others = messages.filter((message) => !message.isMine && !message.status);
    firstUnreadId = others[Math.max(0, others.length - unreadCount)]?.id ?? null;
  }

  const continues = (previous: ThreadMessage | undefined, message: ThreadMessage) => {
    if (!previous) return false;
    const gap = (toTime(message.createdAt) ?? 0) - (toTime(previous.createdAt) ?? 0);
    return previous.isMine === message.isMine && previous.authorRole === message.authorRole && gap < GROUP_GAP_MS;
  };
  const dayOf = (message: ThreadMessage | undefined) => {
    const time = message ? toTime(message.createdAt) : null;
    return time === null ? null : dayStart(time);
  };

  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const next = messages[index + 1];
    const startsDay = !previous || dayOf(previous) !== dayOf(message);
    const nextStartsDay = !next || dayOf(next) !== dayOf(message);
    return {
      message,
      showAuthor: startsDay || !continues(previous, message),
      showUnreadDivider: firstUnreadId !== null && message.id === firstUnreadId,
      startsDay,
      endsGroup: nextStartsDay || !continues(message, next as ThreadMessage),
    };
  });
}

export type ThreadViewer = { role: string; name: string; imageUrl?: string | null };

let localCounter = 0;
export function newClientId(): string {
  localCounter += 1;
  return `local-${Date.now().toString(36)}-${localCounter}`;
}

/** The message shown at once while the request is in flight. */
export function makeOptimisticMessage(text: string, viewer: ThreadViewer, now: Date, clientId = newClientId(), localImageUrl?: string, replyTo?: WorkoutCommentReplyDto | null): ThreadMessage {
  return {
    ...(localImageUrl ? { localImageUrl } : {}),
    ...(replyTo ? { replyTo } : {}),
    id: clientId,
    clientId,
    status: 'sending',
    authorRole: viewer.role,
    authorName: viewer.name,
    authorImageUrl: viewer.imageUrl ?? null,
    text: normalizeCommentText(text),
    createdAt: now.toISOString(),
    editedAt: null,
    isMine: true,
    canEditUntil: null,
  };
}

/** The server saved it: swap the optimistic message for the real one. */
export function resolveOptimistic(messages: readonly ThreadMessage[], clientId: string, saved: WorkoutCommentDto): ThreadMessage[] {
  const next = messages.map((message) => (message.clientId === clientId ? { ...saved } : message));
  return sortByTime(dedupeById(next));
}

export function failOptimistic(messages: readonly ThreadMessage[], clientId: string, error: string): ThreadMessage[] {
  return messages.map((message) => (message.clientId === clientId ? { ...message, status: 'failed' as const, error } : message));
}

export function retryOptimistic(messages: readonly ThreadMessage[], clientId: string): ThreadMessage[] {
  return messages.map((message) => (message.clientId === clientId ? { ...message, status: 'sending' as const, error: undefined } : message));
}

export function discardOptimistic(messages: readonly ThreadMessage[], clientId: string): ThreadMessage[] {
  return messages.filter((message) => message.clientId !== clientId);
}

/** A reload brings the server's list; messages still sending or failed stay at the end. */
export function mergeServerComments(server: readonly WorkoutCommentDto[], local: readonly ThreadMessage[]): ThreadMessage[] {
  const pending = local.filter((message) => message.status);
  return [...sortByTime(dedupeById([...server])), ...pending];
}

function dedupeById<T extends { id: string }>(messages: T[]): T[] {
  const seen = new Set<string>();
  return messages.filter((message) => (seen.has(message.id) ? false : (seen.add(message.id), true)));
}

function sortByTime<T extends { createdAt: string }>(messages: T[]): T[] {
  return [...messages].sort((a, b) => (toTime(a.createdAt) ?? 0) - (toTime(b.createdAt) ?? 0));
}

/** "Unread" lookup built from GET /api/workout-threads/unread. */
export type UnreadIndex = { count: number; has: (target: { assignedWorkoutId?: string | null; activityId?: string | null }) => boolean };

export function buildUnreadIndex(items: readonly WorkoutThreadUnreadItemDto[] | null | undefined): UnreadIndex {
  const keys = new Set<string>();
  (items ?? []).forEach((item) => keys.add(`${item.kind}:${item.id}`));
  return {
    count: keys.size,
    has: ({ assignedWorkoutId, activityId }) =>
      Boolean((assignedWorkoutId && keys.has(`assignment:${assignedWorkoutId}`)) || (activityId && keys.has(`activity:${activityId}`))),
  };
}

/** Reactions anyone may add, in display order (the backend's list wins when the thread sends one). */
export const COMMENT_REACTIONS: readonly string[] = ['👍', '🔥', '💪', '👏', '❤️', '😮'];

/** ✓✓ read: the other side opened the thread after this own message was saved. */
export function isReadByOtherSide(message: Pick<ThreadMessage, 'isMine' | 'status' | 'createdAt'>, otherSideLastReadAt: string | null | undefined): boolean {
  if (!message.isMine || message.status) return false;
  const read = toTime(otherSideLastReadAt ?? '');
  const sent = toTime(message.createdAt);
  return read !== null && sent !== null && read >= sent;
}

const sameEmoji = (left: string, right: string) => left.replace(/️/g, '') === right.replace(/️/g, '');

/**
 * The reactions after the viewer taps `emoji`: the same one again removes it, another one replaces theirs
 * (one reaction per person, like WhatsApp). Used for the optimistic update before the server answers.
 */
export function toggleReaction(reactions: readonly WorkoutCommentReactionDto[] | null | undefined, emoji: string, order: readonly string[] = COMMENT_REACTIONS): WorkoutCommentReactionDto[] {
  const current = reactions ?? [];
  const removing = current.some((reaction) => reaction.mine && sameEmoji(reaction.emoji, emoji));
  const withoutMine = current.map((reaction) => (reaction.mine ? { ...reaction, count: reaction.count - 1, mine: false } : reaction));
  const next = removing
    ? withoutMine
    : withoutMine.some((reaction) => sameEmoji(reaction.emoji, emoji))
      ? withoutMine.map((reaction) => (sameEmoji(reaction.emoji, emoji) ? { ...reaction, count: reaction.count + 1, mine: true } : reaction))
      : [...withoutMine, { emoji, count: 1, mine: true }];
  const rank = (value: string) => {
    const index = order.findIndex((item) => sameEmoji(item, value));
    return index < 0 ? order.length : index;
  };
  return next.filter((reaction) => reaction.count > 0).sort((a, b) => rank(a.emoji) - rank(b.emoji));
}

/** What the reply banner and the optimistic message quote. */
export function replySnapshot(message: ThreadMessage): WorkoutCommentReplyDto {
  return {
    id: message.id,
    authorRole: message.authorRole,
    authorName: message.authorName,
    text: message.text.length > 160 ? `${message.text.slice(0, 160)}…` : message.text,
    hasImage: Boolean(message.image || message.localImageUrl),
    isMine: message.isMine,
    feedbackRpe: message.feedback?.rpe ?? null,
  };
}

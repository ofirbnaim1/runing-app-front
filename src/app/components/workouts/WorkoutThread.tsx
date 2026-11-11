// Coach <-> athlete conversation on one workout, laid out like WhatsApp: grouped bubbles with a tail on the
// first of a group, the time and ✓✓ inside, a long-press (or hover ⌄) menu with reactions, reply, copy and
// edit/delete of your own message for 15 minutes, a sticky day pill, an unread divider, a scroll-down button
// and a pill composer. Shown on workout details (kind "activity"), scheduled workout details ("assignment")
// and the conversation screens.
import { t, tn } from '../../i18n/i18n.ts';
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router';
import { AlertCircle, Camera, Check, ChevronDown, ChevronLeft, Gauge, Clock3, Copy, ImageOff, MessageCircle, Paperclip, Pencil, Reply, RotateCw, Send, Smile, Trash2, X } from 'lucide-react';
import type { WorkoutCommentReplyDto, WorkoutThreadDto, WorkoutThreadKind } from '../../api/contracts';
import {
  deleteWorkoutComment,
  editWorkoutComment,
  fetchWorkoutThread,
  markWorkoutThreadRead,
  postWorkoutComment,
  reactToWorkoutComment,
  uploadWorkoutCommentImage,
} from '../../api/workout-threads';
import { toApiError } from '../../api/client';
import { GlassCard } from '../glass/GlassCard';
import { ToneBadge } from '../glass/StatusBadge';
import { PainPointChips } from '../body/PainPointChips';
import { withBackNavigation } from '../../navigation/backNavigation.ts';
import { describeRpe, formatRpeLabel } from '../../utils/athleteFeedback.ts';
import { PainFlag } from './AthleteFeedback';
import { cn } from '../ui/utils';
import { AthleteScreenCapture, type CapturedScreenshot } from './AthleteScreenCapture';
import {
  COACH_QUICK_REPLIES,
  COMMENT_MAX,
  COMMENT_NEAR_LIMIT,
  COMMENT_REACTIONS,
  buildThreadRows,
  canEditComment,
  canSendComment,
  commentImageState,
  discardOptimistic,
  editMinutesLeft,
  failOptimistic,
  formatCommentClock,
  formatCommentDay,
  formatCommentFullTime,
  isReadByOtherSide,
  makeOptimisticMessage,
  mergeServerComments,
  newClientId,
  normalizeCommentText,
  replySnapshot,
  resolveOptimistic,
  retryOptimistic,
  toggleReaction,
  validateComment,
  type ThreadMessage,
  type ThreadViewer,
} from '../../utils/workoutThread.ts';

export const WORKOUT_THREAD_ID = 'workout-conversation';

/** Emoji the composer's picker offers (the phone keyboard has the rest). */
const COMPOSER_EMOJI = ['👍', '🔥', '💪', '👏', '❤️', '😮', '🙏', '😊', '😅', '😂', '🤔', '👌', '💯', '🎯', '🏆', '🥇', '🏃', '🏃‍♀️', '⏱️', '😴', '🤕', '☀️', '🌧️', '🎉'];
const LONG_PRESS_MS = 420;

export type WorkoutThreadProps = {
  kind: WorkoutThreadKind;
  /** assignedWorkoutId for `assignment`, activityId for `activity`. */
  id: string;
  athleteEmail: string;
  viewer: ThreadViewer;
  /** Called when the thread's unread count is known (0 once it is read). */
  onUnreadChange?: (unreadCount: number) => void;
  /** Inside the conversations inbox: no card and no heading (the inbox supplies both). */
  embedded?: boolean;
  /** A message of the viewer was saved. */
  onSent?: () => void;
  /** Shown on the coach's screen capture; falls back to the email. */
  athleteName?: string;
  /** A full-screen conversation (the Messages screens): the bubbles fill the height, the composer bar sits at the bottom. */
  fullScreen?: boolean;
  /** The other side's name once a message of theirs is known (for the conversation header). */
  onOtherSideName?: (name: string) => void;
  /** The athlete's own feedback card "Edit feedback"; without it the menu opens the run with its form. */
  onEditFeedback?: () => void;
  /** Bump to reload the thread (the feedback card changed outside it). */
  reloadKey?: number;
};

/** Full-screen view of a message's screenshot; tap anywhere or Esc closes it. */
function ImageLightbox({ url, onClose }: { url: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Screenshot')}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(4,6,10,0.88)] p-4 backdrop-blur-sm"
      onClick={onClose}
      data-testid="comment-image-lightbox"
    >
      <img src={url} alt={t('Screenshot')} className="max-h-full max-w-full rounded-[18px] object-contain" />
      <button type="button" className="g-btn absolute end-4 top-[max(1rem,env(safe-area-inset-top))] h-11 w-11 justify-center p-0" aria-label={t('Close')} onClick={onClose}>
        <X aria-hidden="true" className="h-5 w-5" />
      </button>
    </div>
  );
}

/**
 * The screenshot inside a bubble: a tappable thumbnail, or a small italic "Image expired" line after 24 hours.
 * As an `attachment` (the athlete's "Note from the coach") it is a small chip at the side that opens the image
 * only when tapped.
 */
export function CommentImage({ message, now, attachment = false }: { message: Pick<ThreadMessage, 'image' | 'localImageUrl'>; now: Date; attachment?: boolean }) {
  const [zoomed, setZoomed] = useState(false);
  const state = commentImageState(message, now);
  if (state.kind === 'none') return null;
  if (state.kind === 'expired') {
    return (
      <span className="t-small inline-flex items-center gap-1.5 italic leading-tight opacity-75" data-testid="comment-image-expired">
        <ImageOff aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        {t('Image expired')}
      </span>
    );
  }
  return (
    <>
      {attachment ? (
        <button
          type="button"
          className="g-small inline-flex min-h-11 shrink-0 items-center gap-1.5 self-start rounded-full border border-[var(--g-hair)] bg-white/[0.05] px-3 text-g-text-2 transition-colors hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
          onClick={() => setZoomed(true)}
          aria-label={t('Open the photo')}
          data-testid="comment-image"
        >
          <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />
          {t('Photo')}
        </button>
      ) : (
        <button
          type="button"
          className="block overflow-hidden rounded-[9px] border-0 bg-transparent p-0"
          onClick={() => setZoomed(true)}
          aria-label={t('Open the photo')}
          data-testid="comment-image"
        >
          <img src={state.url} alt={t('Screenshot')} className="block max-h-72 w-auto max-w-full object-contain" loading="lazy" />
        </button>
      )}
      {zoomed ? <ImageLightbox url={state.url} onClose={() => setZoomed(false)} /> : null}
    </>
  );
}

/** ✓ saved, ✓✓ in the accent once the other side opened the conversation after it. */
function ReadTicks({ read }: { read: boolean }) {
  return (
    <svg
      viewBox="0 0 18 11"
      className={cn('h-[11px] w-[17px] shrink-0', read ? 'g-tick-read' : 'opacity-80')}
      role="img"
      aria-label={read ? t('Read by the other side') : t('Sent, not read yet')}
      data-testid={read ? 'read-receipt-read' : 'read-receipt-sent'}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {read ? (
        <>
          <path d="M1 5.8 4.2 9 11 1.8" />
          <path d="M7.4 8.2 8.2 9 15 1.8" />
        </>
      ) : (
        <path d="M3.5 5.8 6.7 9 13.5 1.8" />
      )}
    </svg>
  );
}

/** The time, "edited" and the ticks; rendered twice (an invisible copy keeps room at the end of the last line). */
function BubbleMeta({ message, read }: { message: ThreadMessage; read: boolean }) {
  if (message.status === 'sending') return <Clock3 aria-label={t('Sending…')} className="h-3 w-3" />;
  if (message.status === 'failed') return <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />;
  return (
    <>
      {message.editedAt ? <span>{t('edited')}</span> : null}
      <time dateTime={message.createdAt} title={formatCommentFullTime(message.createdAt)}>{formatCommentClock(message.createdAt)}</time>
      {message.isMine ? <ReadTicks read={read} /> : null}
    </>
  );
}

/** "15.10" from the run's local yyyy-MM-dd. */
function formatRunDay(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  return match ? `${Number(match[3])}.${Number(match[2])}` : '';
}

/**
 * The athlete's "How did it feel?" as a message: which run (a link to it), the RPE, pain and the note. The coach
 * replies to it like to any message; it is never edited or deleted here (the athlete edits it on the run).
 */
function FeedbackCardContent({ message, read, athleteEmail }: { message: ThreadMessage; read: boolean; athleteEmail?: string | null }) {
  const feedback = message.feedback!;
  const location = useLocation();
  const to = `/workout/${encodeURIComponent(feedback.activityId)}`;
  const runText = [feedback.runTitle?.trim() || t('Unplanned'), formatRunDay(feedback.runDate)].filter(Boolean).join(' · ');
  const onRunPage = location.pathname === to;
  const state = withBackNavigation(athleteEmail ? { athleteEmail } : {}, { to: `${location.pathname}${location.search}`, label: t('Conversation') });
  return (
    <span className="flex min-w-0 flex-col gap-1.5" data-testid="feedback-card">
      <span className="g-bubble-feedback-head t-caption inline-flex min-w-0 items-center gap-1 font-bold">
        <Gauge aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        {t('Run feedback')}
      </span>
      {onRunPage ? (
        <span className="g-bubble-run t-small min-w-0 max-w-full self-start whitespace-normal rounded-[8px] px-2 py-1 [overflow-wrap:anywhere]" dir="auto" data-testid="feedback-card-run">{runText}</span>
      ) : (
        <Link
          to={to}
          state={state}
          className="g-bubble-run t-small inline-flex min-w-0 max-w-full items-center gap-0.5 self-start rounded-[8px] px-2 py-1 no-underline"
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          data-testid="feedback-card-run"
        >
          <span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]" dir="auto">{runText}</span>
          <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0 ltr:-scale-x-100" />
        </Link>
      )}
      <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
        <ToneBadge tone="neutral" plain>
          <span aria-hidden="true">{formatRpeLabel(feedback.rpe)}</span>
          <span className="sr-only">{describeRpe(feedback.rpe)}</span>
        </ToneBadge>
        {feedback.pain ? <PainFlag /> : null}
      </span>
      {feedback.pain && feedback.painPoints?.length ? <PainPointChips points={feedback.painPoints} /> : null}
      {feedback.pain && feedback.painNote ? (
        <span className="t-small block min-w-0 whitespace-pre-wrap break-words text-missed"><span className="font-semibold">{t('Pain:')}</span> {feedback.painNote}</span>
      ) : null}
      <span className="block min-w-0 whitespace-pre-wrap break-words">
        {message.text}
        <span className="g-bubble-meta-space t-caption invisible inline-flex items-center gap-1 ps-2 leading-none" aria-hidden="true">
          <BubbleMeta message={message} read={read} />
        </span>
      </span>
    </span>
  );
}

/** A quote's line: the feedback card reads "משוב על הריצה · RPE 7 · <note>". */
function quoteText(quote: WorkoutCommentReplyDto): string {
  return quote.feedbackRpe != null
    ? [t('Run feedback'), formatRpeLabel(quote.feedbackRpe), quote.text].filter(Boolean).join(' · ')
    : quote.text || (quote.hasImage ? t('Photo') : '');
}

function quoteAuthor(quote: WorkoutCommentReplyDto): string {
  return quote.isMine ? t('You (reply quote)') : quote.authorName || (quote.authorRole === 'coach' ? t('Coach') : t('Athlete'));
}

/** The bubble itself, shared by the list and the long-press preview. */
function BubbleBody({
  message,
  named,
  tail,
  now,
  read,
  onQuote,
  onMore,
  bubbleRef,
  pressHandlers,
  athleteEmail,
}: {
  message: ThreadMessage;
  named: boolean;
  tail: boolean;
  now: Date;
  read: boolean;
  onQuote?: (id: string) => void;
  onMore?: (anchor: HTMLElement) => void;
  bubbleRef?: (element: HTMLDivElement | null) => void;
  pressHandlers?: Record<string, unknown>;
  /** The coach's run link carries whose run it is. */
  athleteEmail?: string | null;
}) {
  const mine = message.isMine;
  const hasImage = Boolean(message.image || message.localImageUrl);
  const quote = message.replyTo ?? null;
  const imageState = hasImage ? commentImageState(message, now).kind : 'none';
  const thumbnail = imageState === 'ready';
  return (
    <div
      ref={bubbleRef}
      className={cn(
        'g-bubble group relative min-w-0 rounded-[12px] text-[15px] leading-[1.42]',
        mine ? 'g-bubble-mine' : 'g-bubble-theirs',
        Boolean(message.feedback) && 'g-bubble-feedback',
        tail && 'g-bubble-tail',
        thumbnail ? 'p-1' : 'px-2.5 pb-1.5 pt-1.5',
        message.status === 'sending' && 'opacity-75',
        message.status === 'failed' && 'ring-2 ring-missed',
      )}
      data-testid="comment-text"
      {...pressHandlers}
    >
      {onMore ? (
        <button
          type="button"
          className="g-bubble-more absolute end-1 top-1 z-[1] hidden h-6 w-6 place-items-center rounded-full border-0 p-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:grid"
          aria-label={t('Message options')}
          aria-haspopup="menu"
          onClick={(event) => { event.stopPropagation(); onMore(event.currentTarget); }}
          data-testid="comment-more"
        >
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
        </button>
      ) : null}
      {named ? (
        <span className={cn('g-bubble-name t-small block min-w-0 truncate font-semibold', thumbnail && 'px-1.5 pt-0.5')}>{message.authorName}</span>
      ) : null}
      {quote ? (
        <button
          type="button"
          className={cn('g-bubble-quote mb-1 flex w-full min-w-0 flex-col rounded-[8px] border-0 px-2 py-1 text-start', !thumbnail && '-mx-0.5 w-[calc(100%+4px)]')}
          onClick={(event) => { event.stopPropagation(); onQuote?.(quote.id); }}
          data-testid="comment-quote"
        >
          <span className="g-bubble-quote-name t-caption truncate font-bold">{quoteAuthor(quote)}</span>
          <span className="t-small truncate leading-tight opacity-85">
            {quoteText(quote)}
          </span>
        </button>
      ) : null}
      {hasImage ? (
        <span className={cn('block', !thumbnail && 'mb-0.5')}>
          <CommentImage message={message} now={now} />
        </span>
      ) : null}
      {message.feedback ? (
        <FeedbackCardContent message={message} read={read} athleteEmail={athleteEmail} />
      ) : message.text || !thumbnail ? (
        <span className={cn('block min-w-0 whitespace-pre-wrap break-words', thumbnail && 'px-1.5 pb-1')}>
          {message.text}
          <span className="g-bubble-meta-space t-caption invisible inline-flex items-center gap-1 ps-2 leading-none" aria-hidden="true">
            <BubbleMeta message={message} read={read} />
          </span>
        </span>
      ) : null}
      <span
        className={cn(
          'g-bubble-meta t-caption absolute bottom-1 end-2 inline-flex items-center gap-1 leading-none tabular-nums',
          thumbnail && !message.text && 'g-bubble-meta-on-image bottom-2 end-2.5 rounded-full px-1.5 py-0.5',
        )}
      >
        <BubbleMeta message={message} read={read} />
      </span>
    </div>
  );
}

/**
 * One WhatsApp-style message. Mine sit at the start side (right in Hebrew) on solid lilac, the other side's at
 * the end on milky glass; the first bubble of a group carries the tail. A long press (or right click / the
 * hover ⌄ on a desktop) opens the message menu; reactions hang off the bubble's bottom edge.
 */
export function CommentBubble({
  message,
  showAuthor,
  showName,
  now,
  read = false,
  onRetry,
  onDiscard,
  onOpenMenu,
  onQuote,
  onToggleReaction,
  athleteEmail,
}: {
  message: ThreadMessage;
  /** The first bubble of a group (a new author or a gap): tail and the larger gap above. */
  showAuthor: boolean;
  /** Name the other side inside the bubble; defaults to the first bubble of their group. */
  showName?: boolean;
  now: Date;
  /** The other side read this own message (✓✓). */
  read?: boolean;
  onRetry?: () => void;
  onDiscard?: () => void;
  /** Long press / right click / ⌄: open the menu for this bubble. */
  onOpenMenu?: (bubble: HTMLElement) => void;
  /** The quoted message was tapped. */
  onQuote?: (id: string) => void;
  /** A reaction chip under the bubble was tapped. */
  onToggleReaction?: (emoji: string) => void;
  /** The coach's view: whose run a feedback card links to. */
  athleteEmail?: string | null;
}) {
  const mine = message.isMine;
  const failed = message.status === 'failed';
  const named = !mine && (showName ?? showAuthor);
  const reactions = message.reactions ?? [];
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const pressRef = useRef<{ timer: number; x: number; y: number } | null>(null);
  const menuEnabled = Boolean(onOpenMenu) && !message.status;

  const cancelPress = () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };
  const pressHandlers = menuEnabled
    ? {
        onPointerDown: (event: React.PointerEvent) => {
          if (event.pointerType === 'mouse') return;
          cancelPress();
          const timer = window.setTimeout(() => {
            pressRef.current = null;
            if (bubbleRef.current) {
              navigator.vibrate?.(8);
              onOpenMenu?.(bubbleRef.current);
            }
          }, LONG_PRESS_MS);
          pressRef.current = { timer, x: event.clientX, y: event.clientY };
        },
        onPointerMove: (event: React.PointerEvent) => {
          const press = pressRef.current;
          if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelPress();
        },
        onPointerUp: cancelPress,
        onPointerCancel: cancelPress,
        onPointerLeave: cancelPress,
        onContextMenu: (event: React.MouseEvent) => {
          event.preventDefault();
          cancelPress();
          if (bubbleRef.current) onOpenMenu?.(bubbleRef.current);
        },
      }
    : undefined;
  useEffect(() => cancelPress, []);

  return (
    <li
      className={cn('relative flex min-w-0 max-w-[80%] flex-col lg:max-w-[65%]', mine ? 'self-start' : 'self-end', showAuthor ? 'mt-2' : 'mt-0.5', reactions.length > 0 && 'mb-3')}
      data-testid="comment-bubble"
      data-comment-id={message.id}
      data-author-role={message.authorRole}
      data-mine={mine ? 'true' : 'false'}
    >
      <BubbleBody
        message={message}
        named={named}
        tail={showAuthor}
        now={now}
        read={read}
        onQuote={onQuote}
        onMore={menuEnabled ? (anchor) => onOpenMenu?.(bubbleRef.current ?? anchor) : undefined}
        bubbleRef={(element) => { bubbleRef.current = element; }}
        pressHandlers={pressHandlers}
        athleteEmail={athleteEmail}
      />
      {reactions.length > 0 ? (
        // Opposite the time (which sits at the bubble's end corner).
        <span className="absolute -bottom-3 start-2 z-[1] flex" data-testid="comment-reactions">
          <span className="g-reaction-chip t-small inline-flex h-[22px] items-center gap-0.5 rounded-full px-1.5 leading-none">
            {reactions.map((reaction) => (
              <button
                key={reaction.emoji}
                type="button"
                className={cn('inline-flex items-center gap-0.5 rounded-full border-0 bg-transparent p-0 leading-none', reaction.mine && 'g-reaction-mine')}
                onClick={() => onToggleReaction?.(reaction.emoji)}
                aria-pressed={reaction.mine}
                aria-label={t('React with {emoji}', { emoji: reaction.emoji })}
              >
                <span aria-hidden="true">{reaction.emoji}</span>
              </button>
            ))}
            {reactions.reduce((sum, reaction) => sum + reaction.count, 0) > 1 ? (
              <span className="t-caption ps-0.5 font-semibold tabular-nums text-g-text-2">{reactions.reduce((sum, reaction) => sum + reaction.count, 0)}</span>
            ) : null}
          </span>
        </span>
      ) : null}
      {failed ? (
        <div className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-1 pt-1', !mine && 'justify-end')}>
          <span role="alert" className="g-small inline-flex items-center gap-1 text-missed">{message.error || t('Not sent')}</span>
          <button type="button" className="g-link g-small inline-flex min-h-8 items-center gap-1 bg-transparent p-0" onClick={onRetry}>
            <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
            {t('Try again')}
          </button>
          <button type="button" className="g-small g-muted inline-flex min-h-8 items-center bg-transparent p-0 underline" onClick={onDiscard}>{t('Discard message')}</button>
        </div>
      ) : null}
    </li>
  );
}

type MenuState = { message: ThreadMessage; rect: DOMRect; listRect: DOMRect; named: boolean; tail: boolean; read: boolean };

/**
 * The long-press menu: the page dims, the bubble is shown lifted where it was, the reactions row above it and
 * the actions below. Everything is clamped into the viewport. Esc, a tap outside or a scroll closes it.
 */
function MessageMenu({
  state,
  now,
  athleteEmail,
  reactionOrder,
  onClose,
  onReact,
  onReply,
  onCopy,
  onEdit,
  onDelete,
  onEditFeedback,
}: {
  state: MenuState;
  now: Date;
  athleteEmail?: string | null;
  reactionOrder: readonly string[];
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** The athlete's own feedback card: edit it in the "How did it feel?" form. */
  onEditFeedback?: () => void;
}) {
  const { message, rect, listRect } = state;
  const blockRef = useRef<HTMLDivElement | null>(null);
  const [top, setTop] = useState(rect.top - 56);
  const editable = canEditComment(message, now);
  const mineEmoji = (message.reactions ?? []).find((reaction) => reaction.mine)?.emoji;

  useLayoutEffect(() => {
    const block = blockRef.current;
    if (!block) return;
    const height = block.getBoundingClientRect().height;
    const margin = 12;
    setTop(Math.max(margin, Math.min(rect.top - 56, window.innerHeight - height - margin)));
  }, [rect.top]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    const onResize = () => onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    blockRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [onClose]);

  const side = message.isMine ? 'items-start' : 'items-end';
  const style: CSSProperties = { top, left: listRect.left, width: listRect.width };
  const item = 'flex min-h-11 w-full items-center justify-between gap-3 border-0 border-b border-[var(--g-hair-soft)] bg-transparent px-4 text-start text-[15px] text-g-text last:border-b-0 hover:bg-white/[0.06] focus-visible:bg-white/[0.08] focus-visible:outline-none';

  return createPortal(
    // pointer-events-auto + data-sheet-keep: inside a conversation sheet, the open sheet disables taps on <body>
    // and treats taps outside it as "close" — the menu sits outside it, so it opts back in.
    <div className="pointer-events-auto fixed inset-0 z-[90]" data-sheet-keep="" data-testid="message-menu">
      <div className="g-menu-backdrop absolute inset-0" onClick={onClose} onWheel={onClose} onTouchMove={onClose} aria-hidden="true" />
      <div ref={blockRef} className={cn('absolute flex flex-col gap-2 px-0.5', side)} style={style}>
        <div className="g-menu-surface flex gap-0.5 rounded-full p-1" role="group" aria-label={t('Reactions')} data-testid="message-reactions-row">
          {reactionOrder.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className={cn('grid h-10 w-10 place-items-center rounded-full border-0 bg-transparent p-0 text-[24px] leading-none transition-transform hover:scale-110 hover:bg-white/[0.1] focus-visible:bg-white/[0.12] focus-visible:outline-none', mineEmoji === emoji && 'bg-white/[0.14]')}
              onClick={() => onReact(emoji)}
              aria-pressed={mineEmoji === emoji}
              aria-label={t('React with {emoji}', { emoji })}
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="pointer-events-none flex max-h-[42dvh] w-full min-w-0 flex-col overflow-hidden" style={{ alignItems: message.isMine ? 'flex-start' : 'flex-end' }}>
          <div className="g-bubble-lifted min-w-0 max-w-full" style={{ width: rect.width }}>
            <BubbleBody message={message} named={state.named} tail={state.tail} now={now} read={state.read} athleteEmail={athleteEmail} />
          </div>
        </div>
        <div className="g-menu-surface w-[220px] max-w-full overflow-hidden rounded-[14px]" role="menu" aria-label={t('Message options')}>
          <button type="button" role="menuitem" className={item} onClick={onReply}>
            {t('Reply')}
            <Reply aria-hidden="true" className="h-4 w-4 text-g-text-2 rtl:-scale-x-100" />
          </button>
          {message.text ? (
            <button type="button" role="menuitem" className={item} onClick={onCopy}>
              {t('Copy')}
              <Copy aria-hidden="true" className="h-4 w-4 text-g-text-2" />
            </button>
          ) : null}
          {message.feedback && message.isMine && onEditFeedback ? (
            <button type="button" role="menuitem" className={item} onClick={onEditFeedback} data-testid="message-menu-edit-feedback">
              {t('Edit feedback')}
              <Pencil aria-hidden="true" className="h-4 w-4 text-g-text-2" />
            </button>
          ) : null}
          {editable && message.text ? (
            <button type="button" role="menuitem" className={item} onClick={onEdit}>
              {t('Edit')}
              <Pencil aria-hidden="true" className="h-4 w-4 text-g-text-2" />
            </button>
          ) : null}
          {editable ? (
            <button type="button" role="menuitem" className={cn(item, 'text-[#ff8a9b]')} onClick={onDelete}>
              {t('Delete')}
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : null}
          {editable ? (
            <p className="t-caption m-0 px-4 pb-2 pt-1.5 text-g-muted">{t('You can edit for {minutes} more min.', { minutes: Math.max(1, editMinutesLeft(message, now)) })}</p>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** "Today", "Yesterday" or the date: a pill that stays pinned at the top while its day scrolls by. */
function DaySeparator({ label }: { label: string }) {
  return (
    <li className="pointer-events-none sticky top-1.5 z-[2] flex justify-center py-1.5" role="separator" aria-label={label} data-testid="thread-day">
      <span className="g-day-pill t-caption rounded-full px-3 py-1 font-semibold leading-none">{label}</span>
    </li>
  );
}

function UnreadDivider({ count }: { count: number }) {
  const label = tn(count, 'One unread message', '{count} unread messages');
  return (
    <li className="flex justify-center py-1.5" role="separator" aria-label={label} data-testid="unread-divider">
      <span className="g-unread-pill t-caption rounded-full px-3.5 py-1 font-bold leading-none">{label}</span>
    </li>
  );
}

/** Coach quick replies: one tap puts the text in the composer (not sent until the coach sends it). */
export function QuickReplies({ onPick, disabled }: { onPick: (text: string) => void; disabled?: boolean }) {
  return (
    <div className="flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label={t('Quick replies')} data-testid="quick-replies">
      {COACH_QUICK_REPLIES.map((reply) => (
        <button key={reply} type="button" className="g-quick-reply t-small h-8 shrink-0 whitespace-nowrap rounded-full px-3 font-semibold" disabled={disabled} onClick={() => onPick(t(reply))}>
          {t(reply)}
        </button>
      ))}
    </div>
  );
}

/** A small grid of emoji above the composer; a pick goes in at the cursor. */
function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node) && !(event.target as HTMLElement).closest('[data-emoji-toggle]')) onClose();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div ref={ref} className="g-menu-surface absolute bottom-full start-0 z-[5] mb-2 grid grid-cols-8 gap-0.5 rounded-[16px] p-2" role="group" aria-label={t('Add an emoji')} data-testid="emoji-picker">
      {COMPOSER_EMOJI.map((emoji) => (
        <button key={emoji} type="button" className="grid h-9 w-9 place-items-center rounded-[10px] border-0 bg-transparent p-0 text-[22px] leading-none hover:bg-white/[0.1]" onClick={() => onPick(emoji)}>
          {emoji}
        </button>
      ))}
    </div>
  );
}

const prefersEnterToSend = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export function WorkoutThread({ kind, id, athleteEmail, viewer, onUnreadChange, embedded = false, onSent, athleteName, fullScreen = false, onOtherSideName, onEditFeedback, reloadKey = 0 }: WorkoutThreadProps) {
  const isAthlete = viewer.role === 'athlete';
  const navigate = useNavigate();
  const headingId = useId();
  const composerId = useId();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [otherSideLastReadAt, setOtherSideLastReadAt] = useState<string | null>(null);
  const [reactionOrder, setReactionOrder] = useState<readonly string[]>(COMMENT_REACTIONS);
  const [limits, setLimits] = useState({ maxComments: 50 });
  const [draft, setDraft] = useState('');
  const [composeError, setComposeError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [attachment, setAttachment] = useState<CapturedScreenshot | null>(null);
  const [replyTo, setReplyTo] = useState<WorkoutCommentReplyDto | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [atBottom, setAtBottom] = useState(true);
  const [awayNew, setAwayNew] = useState(0);
  // Screenshots of messages still sending (or failed), so a retry can upload them again.
  const pendingImagesRef = useRef(new Map<string, Blob>());
  const [now, setNow] = useState(() => new Date());
  const listRef = useRef<HTMLUListElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const stickToBottomRef = useRef(true);
  const othersCountRef = useRef(0);
  const messagesRef = useRef<ThreadMessage[]>([]);
  messagesRef.current = messages;
  const activeKey = `${kind}:${id}:${athleteEmail}`;
  const activeKeyRef = useRef(activeKey);
  activeKeyRef.current = activeKey;

  const applyThread = useCallback((thread: WorkoutThreadDto) => {
    setMessages((current) => mergeServerComments(thread.comments, current));
    setUnreadCount(thread.unreadCount);
    setOtherSideLastReadAt(thread.otherSideLastReadAt ?? null);
    if (thread.reactions?.length) setReactionOrder(thread.reactions);
    setLimits({ maxComments: thread.maxComments || 50 });
    onUnreadChange?.(thread.unreadCount);
    const other = thread.comments.find((comment) => !comment.isMine && comment.authorName);
    if (other) onOtherSideName?.(other.authorName);
  }, [onUnreadChange, onOtherSideName]);

  const load = useCallback(async (silent: boolean) => {
    const requested = activeKeyRef.current;
    try {
      if (!silent) {
        setLoading(true);
        setLoadError('');
      }
      const thread = await fetchWorkoutThread(kind, id, athleteEmail);
      if (activeKeyRef.current !== requested) return;
      applyThread(thread);
      if (thread.unreadCount > 0) {
        // Opening the conversation reads it. The divider keeps showing where the new messages start.
        void markWorkoutThreadRead(kind, id, athleteEmail).then(() => onUnreadChange?.(0)).catch(() => undefined);
      }
    } catch (error) {
      if (activeKeyRef.current !== requested) return;
      if (!silent) setLoadError(toApiError(error).message || t('Could not load the conversation.'));
    } finally {
      if (activeKeyRef.current === requested && !silent) setLoading(false);
    }
  }, [applyThread, athleteEmail, id, kind, onUnreadChange]);

  useEffect(() => {
    setMessages([]);
    setUnreadCount(0);
    setOtherSideLastReadAt(null);
    setDraft('');
    setEditingId(null);
    setAttachment(null);
    setReplyTo(null);
    setMenu(null);
    setAwayNew(0);
    othersCountRef.current = 0;
    stickToBottomRef.current = true;
    void load(false);
  }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reloadKey > 0) void load(true);
  }, [reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fresh when the tab comes back; the clock also ticks so the edit window stays true.
  useEffect(() => {
    const refresh = () => {
      setNow(new Date());
      if (document.visibilityState === 'visible') void load(true);
    };
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(timer);
    };
  }, [load]);

  // Stay at the newest message; scrolled up, count the other side's new ones on the ⌄ button instead.
  useEffect(() => {
    const others = messages.filter((message) => !message.isMine).length;
    const added = others - othersCountRef.current;
    othersCountRef.current = others;
    const list = listRef.current;
    if (!list) return;
    if (stickToBottomRef.current) list.scrollTop = list.scrollHeight;
    else if (added > 0 && !loading) setAwayNew((count) => count + added);
  }, [messages, loading]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 1600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const rows = useMemo(() => buildThreadRows(messages, unreadCount), [messages, unreadCount]);
  const confirmedCount = messages.filter((message) => !message.status).length;
  const atCap = confirmedCount >= limits.maxComments;

  const scrollToBottom = (smooth = true) => {
    const list = listRef.current;
    if (!list) return;
    stickToBottomRef.current = true;
    list.scrollTo({ top: list.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    setAwayNew(0);
  };

  const scrollToMessage = (commentId: string) => {
    const target = listRef.current?.querySelector<HTMLElement>(`[data-comment-id="${CSS.escape(commentId)}"]`);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('g-bubble-flash');
    window.setTimeout(() => target.classList.remove('g-bubble-flash'), 1200);
  };

  const send = useCallback(async (clientId: string, text: string, replyToId?: string) => {
    const requested = activeKeyRef.current;
    try {
      const image = pendingImagesRef.current.get(clientId);
      const imageKey = image ? await uploadWorkoutCommentImage(kind, id, athleteEmail, image) : undefined;
      const saved = await postWorkoutComment(kind, id, athleteEmail, text, imageKey, replyToId);
      if (activeKeyRef.current !== requested) return;
      pendingImagesRef.current.delete(clientId);
      const local = messagesRef.current.find((message) => message.clientId === clientId)?.localImageUrl;
      // The server's copy replaces the local preview; release it once that has had time to load.
      if (local) window.setTimeout(() => URL.revokeObjectURL(local), 60000);
      setMessages((current) => resolveOptimistic(current, clientId, saved));
      onSent?.();
    } catch (error) {
      if (activeKeyRef.current !== requested) return;
      setMessages((current) => failOptimistic(current, clientId, toApiError(error).message || t('Not sent')));
    }
  }, [athleteEmail, id, kind, onSent]);

  const submit = () => {
    const result = validateComment(draft, Boolean(attachment));
    if (!result.ok) {
      setComposeError(result.error);
      return;
    }
    if (atCap) return;
    setComposeError('');
    const clientId = newClientId();
    if (attachment) pendingImagesRef.current.set(clientId, attachment.blob);
    const optimistic = makeOptimisticMessage(result.text, viewer, new Date(), clientId, attachment?.previewUrl, replyTo);
    stickToBottomRef.current = true;
    setMessages((current) => [...current, optimistic]);
    setDraft('');
    setEmojiOpen(false);
    if (composerRef.current) composerRef.current.style.height = '';
    setAttachment(null);
    const replyId = replyTo?.id;
    setReplyTo(null);
    void send(clientId, result.text, replyId);
  };

  const retry = (message: ThreadMessage) => {
    if (!message.clientId) return;
    setMessages((current) => retryOptimistic(current, message.clientId as string));
    void send(message.clientId, message.text, message.replyTo?.id);
  };

  const react = async (message: ThreadMessage, emoji: string) => {
    const before = message.reactions ?? [];
    const removing = before.some((reaction) => reaction.mine && reaction.emoji === emoji);
    setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, reactions: toggleReaction(item.reactions, emoji, reactionOrder) } : item)));
    try {
      const saved = await reactToWorkoutComment(kind, id, athleteEmail, message.id, removing ? null : emoji);
      setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, ...saved } : item)));
    } catch (error) {
      setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, reactions: before } : item)));
      setComposeError(toApiError(error).message || t('Could not save your change. Try again.'));
    }
  };

  const openMenu = (row: { message: ThreadMessage; showAuthor: boolean }, bubble: HTMLElement) => {
    const list = listRef.current;
    if (!list) return;
    setEmojiOpen(false);
    setMenu({
      message: row.message,
      rect: bubble.getBoundingClientRect(),
      listRect: list.getBoundingClientRect(),
      named: !isAthlete && !row.message.isMine && row.showAuthor,
      tail: row.showAuthor,
      read: isReadByOtherSide(row.message, otherSideLastReadAt),
    });
  };

  const focusComposer = () => window.setTimeout(() => composerRef.current?.focus(), 0);

  const startEdit = (message: ThreadMessage) => {
    setEditingId(message.id);
    setEditDraft(message.text);
    setEditError('');
    setConfirmDeleteId(null);
  };

  const saveEdit = async (message: ThreadMessage) => {
    const result = validateComment(editDraft, Boolean(message.image));
    if (!result.ok) {
      setEditError(result.error);
      return;
    }
    if (result.text === normalizeCommentText(message.text)) {
      setEditingId(null);
      return;
    }
    try {
      setEditBusy(true);
      setEditError('');
      const saved = await editWorkoutComment(kind, id, athleteEmail, message.id, result.text);
      setMessages((current) => current.map((item) => (item.id === message.id ? { ...saved } : item)));
      setEditingId(null);
    } catch (error) {
      setEditError(toApiError(error).message || t('Could not save your change. Try again.'));
    } finally {
      setEditBusy(false);
    }
  };

  const remove = async (message: ThreadMessage) => {
    try {
      setEditBusy(true);
      await deleteWorkoutComment(kind, id, athleteEmail, message.id);
      setMessages((current) => current.filter((item) => item.id !== message.id));
      setConfirmDeleteId(null);
    } catch (error) {
      setConfirmDeleteId(null);
      setComposeError(toApiError(error).message || t('Could not delete the message. Try again.'));
    } finally {
      setEditBusy(false);
    }
  };

  const insertEmoji = (emoji: string) => {
    const el = composerRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`.slice(0, COMMENT_MAX);
    setDraft(next);
    window.setTimeout(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    }, 0);
  };

  const nearLimit = draft.length >= COMMENT_NEAR_LIMIT;
  const heading = isAthlete ? t('Conversation with your coach') : t('Conversation with the athlete');
  const emptyPrompt = isAthlete ? t('Ask your coach a question about this workout.') : t('Start the conversation: leave the athlete a note about this workout.');
  const showQuickReplies = !isAthlete && !draft.trim() && !attachment && !atCap;

  const bare = embedded || fullScreen;
  const Shell = bare ? 'div' : GlassCard;
  const shellProps = bare
    ? { className: cn('g-thread flex min-w-0 flex-col', fullScreen ? 'min-h-0 flex-1' : 'gap-2'), 'data-testid': 'workout-thread' }
    : { as: 'section' as const, id: WORKOUT_THREAD_ID, 'aria-labelledby': headingId, className: 'g-thread flex min-w-0 scroll-mt-4 flex-col gap-2', 'data-testid': 'workout-thread' };

  return (
    <Shell {...(shellProps as Record<string, unknown>)}>
      {bare ? null : (
        <div className="flex min-w-0 items-center gap-2">
          <MessageCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-g-accent" />
          <h2 id={headingId} className="g-h3 m-0 min-w-0">{heading}</h2>
          {unreadCount > 0 ? (
            <span className="g-small shrink-0 rounded-full bg-[var(--g-accent)] px-2 font-semibold text-[var(--g-on-accent)]" data-testid="thread-unread-badge">
              {t('{count} new', { count: unreadCount })}
            </span>
          ) : null}
        </div>
      )}

      {loading ? (
        <p role="status" className={cn('g-small g-muted m-0', fullScreen && 'px-4 py-3')}>{t('Loading the conversation…')}</p>
      ) : loadError ? (
        <div className={cn('flex flex-wrap items-center gap-3', fullScreen && 'px-4 py-3')} role="alert">
          <p className="g-small m-0 text-missed">{loadError}</p>
          <button type="button" className="g-btn g-btn-sm" onClick={() => void load(false)}>{t('Retry')}</button>
        </div>
      ) : (
        <>
          {rows.length === 0 ? (
            <div className={cn('flex flex-col items-center gap-1 rounded-[14px] border border-dashed border-[var(--g-hair)] px-4 py-6 text-center', fullScreen && 'mx-4 my-auto')} data-testid="thread-empty">
              <MessageCircle aria-hidden="true" className="h-6 w-6 text-g-muted" />
              <p className="g-body m-0 text-g-text-2">{emptyPrompt}</p>
            </div>
          ) : (
            <div className={cn('relative flex min-w-0 flex-col', fullScreen && 'min-h-0 flex-1')}>
              <ul
                ref={listRef}
                className={cn(
                  'm-0 flex min-w-0 list-none flex-col overflow-y-auto overscroll-contain p-0 pb-1',
                  fullScreen ? 'min-h-0 flex-1 px-3 [&>:first-child]:mt-auto lg:px-[6%]' : embedded ? 'max-h-[min(34dvh,22rem)] px-2 lg:max-h-[min(58dvh,36rem)]' : 'max-h-[min(60vh,32rem)] px-2',
                )}
                aria-label={t('Messages')}
                aria-live="polite"
                onScroll={(event) => {
                  const el = event.currentTarget;
                  const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
                  stickToBottomRef.current = distance < 48;
                  setAtBottom(distance < 160);
                  if (distance < 48) setAwayNew(0);
                  if (menu) setMenu(null);
                }}
                data-testid="thread-list"
              >
                {rows.map(({ message, showAuthor, showUnreadDivider, startsDay }) => (
                  <Fragment key={message.clientId ?? message.id}>
                    {startsDay ? <DaySeparator label={formatCommentDay(message.createdAt, now)} /> : null}
                    {showUnreadDivider ? <UnreadDivider count={unreadCount} /> : null}
                    {editingId === message.id ? (
                      <li className="mt-2 flex min-w-0 flex-col gap-2 self-stretch" data-testid="comment-edit">
                        <label className="g-field-label" htmlFor={`${composerId}-edit`}>{t('Edit message')}</label>
                        <textarea
                          id={`${composerId}-edit`}
                          rows={3}
                          maxLength={COMMENT_MAX}
                          value={editDraft}
                          onChange={(event) => {
                            setEditDraft(event.target.value);
                            if (editError) setEditError('');
                          }}
                          className="g-input min-h-[84px] resize-y"
                          disabled={editBusy}
                          autoFocus
                        />
                        <p className="g-small g-muted m-0">{t('You can edit for {minutes} more min.', { minutes: Math.max(1, editMinutesLeft(message, now)) })}</p>
                        {editError ? <p role="alert" className="g-small m-0 text-missed">{editError}</p> : null}
                        <div className="flex flex-wrap gap-2">
                          <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => void saveEdit(message)} disabled={editBusy || !canSendComment(editDraft, Boolean(message.image))}>
                            <Check aria-hidden="true" className="h-4 w-4" />
                            {t('Save changes')}
                          </button>
                          <button type="button" className="g-btn g-btn-sm" onClick={() => setEditingId(null)} disabled={editBusy}>
                            <X aria-hidden="true" className="h-4 w-4" />
                            {t('Cancel')}
                          </button>
                        </div>
                      </li>
                    ) : confirmDeleteId === message.id ? (
                      <li className="mt-2 flex min-w-0 flex-wrap items-center gap-2 self-stretch rounded-[14px] border border-[var(--g-hair)] p-3" data-testid="comment-delete-confirm">
                        <span className="g-small text-g-text">{t('Delete this message?')}</span>
                        <button type="button" className="g-btn g-btn-sm" onClick={() => void remove(message)} disabled={editBusy}>{t('Delete')}</button>
                        <button type="button" className="g-btn g-btn-sm" onClick={() => setConfirmDeleteId(null)} disabled={editBusy}>{t('Keep')}</button>
                      </li>
                    ) : (
                      <CommentBubble
                        message={message}
                        showAuthor={showAuthor}
                        // The athlete's other side is always their coach (named in the header); a coach sees who wrote.
                        showName={!isAthlete && showAuthor}
                        now={now}
                        read={isReadByOtherSide(message, otherSideLastReadAt)}
                        onRetry={() => retry(message)}
                        onDiscard={() => {
                          pendingImagesRef.current.delete(message.clientId as string);
                          if (message.localImageUrl) URL.revokeObjectURL(message.localImageUrl);
                          setMessages((current) => discardOptimistic(current, message.clientId as string));
                        }}
                        onOpenMenu={(bubble) => openMenu({ message, showAuthor }, bubble)}
                        athleteEmail={isAthlete ? null : athleteEmail}
                        onQuote={scrollToMessage}
                        onToggleReaction={(emoji) => void react(message, emoji)}
                      />
                    )}
                  </Fragment>
                ))}
              </ul>
              {!atBottom ? (
                <button
                  type="button"
                  className="g-scroll-fab absolute bottom-2 end-3 z-[3] grid h-10 w-10 place-items-center rounded-full p-0"
                  onClick={() => scrollToBottom()}
                  aria-label={t('Scroll to the latest message')}
                  data-testid="thread-scroll-down"
                >
                  <ChevronDown aria-hidden="true" className="h-5 w-5" />
                  {awayNew > 0 ? (
                    <span className="absolute -top-1.5 -start-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--g-accent)] t-caption px-1 font-extrabold leading-none text-[var(--g-on-accent)] tabular-nums">
                      {awayNew}
                    </span>
                  ) : null}
                </button>
              ) : null}
              {toast ? (
                <span role="status" className="g-toast-pill t-small pointer-events-none absolute bottom-3 start-1/2 z-[4] -translate-x-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 font-bold rtl:translate-x-1/2">
                  {toast}
                </span>
              ) : null}
            </div>
          )}

          <form
            className={cn('flex min-w-0 flex-col gap-1.5', fullScreen && 'g-composer-bar shrink-0 px-2 pt-1.5')}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            data-testid="thread-composer"
          >
            {showQuickReplies ? <QuickReplies onPick={(text) => { setDraft(text); setComposeError(''); focusComposer(); }} /> : null}
            {replyTo ? (
              <div className="g-reply-banner flex min-w-0 items-center gap-2 rounded-[12px] py-1.5 pe-1 ps-2.5" data-testid="composer-reply">
                <div className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="t-caption truncate font-bold text-g-accent">{quoteAuthor(replyTo)}</span>
                  <span className="t-small truncate text-g-text-2">{quoteText(replyTo)}</span>
                </div>
                <button type="button" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-g-text-2 hover:bg-white/[0.08]" aria-label={t('Cancel the reply')} onClick={() => setReplyTo(null)}>
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            ) : null}
            {attachment ? (
              <div className="flex min-w-0 items-center gap-3 rounded-[14px] border border-[var(--g-hair)] bg-[rgba(255,255,255,0.05)] p-2" data-testid="composer-attachment">
                <img src={attachment.previewUrl} alt={t('Screenshot')} className="h-16 w-auto max-w-[6rem] rounded-[10px] object-cover" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="g-small font-semibold text-g-text">{t('Screenshot attached')}</span>
                  <span className="g-small g-muted">{t('The athlete sees the image for 24 hours; the text stays.')}</span>
                </div>
                <button
                  type="button"
                  className="g-btn h-9 w-9 shrink-0 justify-center p-0"
                  aria-label={t('Remove the screenshot')}
                  onClick={() => {
                    URL.revokeObjectURL(attachment.previewUrl);
                    setAttachment(null);
                  }}
                  data-testid="composer-attachment-remove"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            ) : null}
            <label className="sr-only" htmlFor={composerId}>{t('Write a message')}</label>
            <div className="relative flex min-w-0 items-end gap-1.5">
              {emojiOpen ? <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} /> : null}
              <div className="g-composer-pill flex min-h-11 min-w-0 flex-1 items-end gap-0.5 rounded-[22px] px-1">
                <button
                  type="button"
                  className="mb-1 grid h-9 w-9 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-g-text-2 hover:text-g-text"
                  onClick={() => setEmojiOpen((open) => !open)}
                  disabled={atCap}
                  aria-label={t('Add an emoji')}
                  aria-expanded={emojiOpen}
                  data-emoji-toggle=""
                  data-testid="composer-emoji"
                >
                  <Smile aria-hidden="true" className="h-[22px] w-[22px]" />
                </button>
                <textarea
                  ref={composerRef}
                  id={composerId}
                  rows={1}
                  maxLength={COMMENT_MAX}
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    if (composeError) setComposeError('');
                    // Grows with the text up to five lines, like a chat composer.
                    const el = event.currentTarget;
                    el.style.height = 'auto';
                    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                    // A desktop keyboard: Enter sends, Shift+Enter starts a new line. A phone keyboard has no
                    // Shift, so Enter keeps writing there (Ctrl/Cmd+Enter still sends).
                    if (event.ctrlKey || event.metaKey || (!event.shiftKey && prefersEnterToSend())) {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={atCap ? t('This conversation is full.') : t('Write a message…')}
                  className="g-composer-input min-h-11 min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-[11px] text-base leading-[1.4] text-g-text outline-none placeholder:text-g-muted"
                  disabled={atCap}
                />
                {!isAthlete ? (
                  <button
                    type="button"
                    className="mb-1 grid h-9 w-9 shrink-0 place-items-center rounded-full border-0 bg-transparent p-0 text-g-text-2 hover:text-g-text"
                    onClick={() => setCaptureOpen(true)}
                    disabled={atCap}
                    aria-label={t("Capture the athlete's screen")}
                    title={t("Capture the athlete's screen")}
                    data-testid="composer-capture"
                  >
                    <Camera aria-hidden="true" className="h-5 w-5" />
                  </button>
                ) : null}
              </div>
              <button
                type="submit"
                className="g-send-btn grid h-11 w-11 shrink-0 place-items-center rounded-full border-0 p-0"
                disabled={atCap || !canSendComment(draft, Boolean(attachment))}
                aria-label={t('Send')}
              >
                <Send aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" />
              </button>
            </div>
            {composeError || nearLimit ? (
              <div className="flex min-w-0 items-center justify-between gap-3 px-1">
                {composeError ? <p role="alert" className="g-small m-0 text-missed">{composeError}</p> : <span />}
                {nearLimit ? <span className="g-small g-muted shrink-0">{draft.length}/{COMMENT_MAX}</span> : null}
              </div>
            ) : null}
          </form>
          {menu ? (
            <MessageMenu
              state={menu}
              now={now}
              athleteEmail={isAthlete ? null : athleteEmail}
              onEditFeedback={() => {
                const feedback = menu.message.feedback;
                setMenu(null);
                if (onEditFeedback) onEditFeedback();
                else if (feedback) navigate(`/workout/${encodeURIComponent(feedback.activityId)}`, { state: { editFeedback: true } });
              }}
              reactionOrder={reactionOrder}
              onClose={() => setMenu(null)}
              onReact={(emoji) => {
                const message = menu.message;
                setMenu(null);
                void react(message, emoji);
              }}
              onReply={() => {
                setReplyTo(replySnapshot(menu.message));
                setMenu(null);
                focusComposer();
              }}
              onCopy={() => {
                const text = menu.message.text;
                setMenu(null);
                void navigator.clipboard?.writeText(text).then(() => setToast(t('Message copied')), () => undefined);
              }}
              onEdit={() => {
                startEdit(menu.message);
                setMenu(null);
              }}
              onDelete={() => {
                setConfirmDeleteId(menu.message.id);
                setEditingId(null);
                setMenu(null);
              }}
            />
          ) : null}
          {!isAthlete ? (
            <AthleteScreenCapture
              open={captureOpen}
              onOpenChange={setCaptureOpen}
              athleteEmail={athleteEmail}
              athleteName={athleteName || athleteEmail.split('@')[0]}
              kind={kind}
              id={id}
              onAttach={(shot) => {
                if (attachment) URL.revokeObjectURL(attachment.previewUrl);
                setAttachment(shot);
                setComposeError('');
              }}
            />
          ) : null}
        </>
      )}
    </Shell>
  );
}

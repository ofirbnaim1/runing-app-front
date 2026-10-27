// Coach <-> athlete conversation on one workout (TrainingPeaks-style comments). Chat bubbles, optimistic
// send with retry, edit/delete of your own message for 15 minutes, unread divider, coach quick replies.
// Shown on workout details (kind "activity") and scheduled workout details (kind "assignment").
import { t } from '../../i18n/i18n.ts';
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, Camera, Check, ImageOff, MessageCircle, Paperclip, Pencil, RotateCw, Send, Trash2, X } from 'lucide-react';
import type { WorkoutThreadDto, WorkoutThreadKind } from '../../api/contracts';
import {
  deleteWorkoutComment,
  editWorkoutComment,
  fetchWorkoutThread,
  markWorkoutThreadRead,
  postWorkoutComment,
  uploadWorkoutCommentImage,
} from '../../api/workout-threads';
import { toApiError } from '../../api/client';
import { GlassCard } from '../glass/GlassCard';
import { cn } from '../ui/utils';
import { AthleteScreenCapture, type CapturedScreenshot } from './AthleteScreenCapture';
import {
  COACH_QUICK_REPLIES,
  COMMENT_MAX,
  COMMENT_NEAR_LIMIT,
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
  makeOptimisticMessage,
  mergeServerComments,
  newClientId,
  normalizeCommentText,
  resolveOptimistic,
  retryOptimistic,
  validateComment,
  type ThreadMessage,
  type ThreadViewer,
} from '../../utils/workoutThread.ts';

export const WORKOUT_THREAD_ID = 'workout-conversation';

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
  /** A full-screen conversation (the athlete's Messages tab): the bubbles fill the height, the composer sits at the bottom. */
  fullScreen?: boolean;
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
 * The screenshot inside a bubble: a tappable thumbnail, or "Image expired" after 24 hours. As an `attachment`
 * (the athlete's "Note from the coach") it is a small chip at the side that opens the image only when tapped.
 */
export function CommentImage({ message, now, attachment = false }: { message: Pick<ThreadMessage, 'image' | 'localImageUrl'>; now: Date; attachment?: boolean }) {
  const [zoomed, setZoomed] = useState(false);
  const state = commentImageState(message, now);
  if (state.kind === 'none') return null;
  if (state.kind === 'expired') {
    return (
      <span className="g-small inline-flex items-center gap-1.5 self-start rounded-[12px] border border-dashed border-current px-2.5 py-1.5 opacity-75" data-testid="comment-image-expired">
        <ImageOff aria-hidden="true" className="h-3.5 w-3.5" />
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
          className="block overflow-hidden rounded-[12px] border-0 bg-transparent p-0"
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

/**
 * One WhatsApp-style bubble. Pure presentation, so it can be rendered on its own. Mine sit at the end side on
 * solid lilac, the other side's at the start on milky glass; the time sits inside, and the last bubble of a
 * group carries the tail. No read ticks: the athlete never feels watched for a reply.
 */
export function CommentBubble({
  message,
  showAuthor,
  endsGroup = true,
  showName,
  now,
  onRetry,
  onDiscard,
  onEdit,
  onDelete,
}: {
  message: ThreadMessage;
  /** The first bubble of a group (a new author or a gap). */
  showAuthor: boolean;
  /** The last bubble of a group: draw the tail. */
  endsGroup?: boolean;
  /** Name the other side inside the bubble; defaults to the first bubble of their group. */
  showName?: boolean;
  now: Date;
  onRetry?: () => void;
  onDiscard?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const mine = message.isMine;
  const isCoach = message.authorRole === 'coach';
  const failed = message.status === 'failed';
  const sending = message.status === 'sending';
  const editable = canEditComment(message, now);
  const hasImage = Boolean(message.image || message.localImageUrl);
  const named = !mine && (showName ?? showAuthor);
  return (
    <li
      className={cn('flex min-w-0 max-w-[85%] flex-col gap-1 sm:max-w-[72%]', mine ? 'self-start' : 'self-end', showAuthor && 'mt-1.5')}
      data-testid="comment-bubble"
      data-author-role={message.authorRole}
      data-mine={mine ? 'true' : 'false'}
    >
      <div
        className={cn(
          'g-bubble flex min-w-0 flex-col gap-0.5 rounded-[18px] px-3 pb-1.5 pt-2',
          mine ? 'g-bubble-mine' : 'g-bubble-theirs',
          endsGroup && (mine ? 'rounded-es-[6px]' : 'rounded-ee-[6px]'),
          sending && 'opacity-70',
          failed && 'ring-2 ring-missed',
          hasImage && 'p-1.5',
        )}
        data-testid="comment-text"
      >
        {named ? (
          <span className={cn('g-bubble-name t-small min-w-0 truncate font-semibold', hasImage && 'px-1.5 pt-0.5')}>
            {message.authorName}
            <span className="font-normal opacity-75"> · {isCoach ? t('Coach') : t('Athlete')}</span>
          </span>
        ) : null}
        {hasImage ? <CommentImage message={message} now={now} /> : null}
        {message.text ? <span className={cn('min-w-0 whitespace-pre-wrap break-words text-[15px] leading-[1.45]', hasImage && 'px-1.5')}>{message.text}</span> : null}
        <span className={cn('g-bubble-meta t-caption flex items-center justify-end gap-1 self-end leading-none tabular-nums', hasImage && 'px-1.5 pb-0.5')}>
          {sending ? (
            t('Sending…')
          ) : failed ? (
            <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
          ) : (
            <time dateTime={message.createdAt} title={formatCommentFullTime(message.createdAt)}>
              {message.editedAt ? `${t('edited')} · ` : ''}
              {formatCommentClock(message.createdAt)}
            </time>
          )}
        </span>
      </div>
      {failed || editable ? (
        <div className={cn('flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-1', mine && 'justify-end')}>
          {failed ? (
            <>
              <span role="alert" className="g-small inline-flex items-center gap-1 text-missed">{message.error || t('Not sent')}</span>
              <button type="button" className="g-link g-small inline-flex min-h-8 items-center gap-1 bg-transparent p-0" onClick={onRetry}>
                <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
                {t('Try again')}
              </button>
              <button type="button" className="g-small g-muted inline-flex min-h-8 items-center bg-transparent p-0 underline" onClick={onDiscard}>{t('Discard message')}</button>
            </>
          ) : null}
          {editable ? (
            <>
              <button type="button" className="g-small g-muted inline-flex min-h-8 items-center gap-1 bg-transparent p-0" onClick={onEdit} aria-label={t('Edit message')}>
                <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                {t('Edit')}
              </button>
              <button type="button" className="g-small g-muted inline-flex min-h-8 items-center gap-1 bg-transparent p-0" onClick={onDelete} aria-label={t('Delete message')}>
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                {t('Delete')}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** "Today", "Yesterday" or the date, centred between two days of messages. */
function DaySeparator({ label }: { label: string }) {
  return (
    <li className="flex justify-center py-1.5" role="separator" aria-label={label} data-testid="thread-day">
      <span className="g-day-pill t-caption rounded-full px-3 py-1 font-semibold leading-none">{label}</span>
    </li>
  );
}

function UnreadDivider() {
  return (
    <li className="flex items-center gap-3 py-1" role="separator" aria-label={t('New messages')} data-testid="unread-divider">
      <span className="h-px flex-1 bg-[var(--g-accent)] opacity-50" />
      <span className="g-small font-semibold text-g-accent">{t('New')}</span>
      <span className="h-px flex-1 bg-[var(--g-accent)] opacity-50" />
    </li>
  );
}

/** Coach quick replies: one tap puts the text in the composer (not sent until the coach sends it). */
export function QuickReplies({ onPick, disabled }: { onPick: (text: string) => void; disabled?: boolean }) {
  return (
    <div className="g-chips flex flex-wrap gap-2" role="group" aria-label={t('Quick replies')} data-testid="quick-replies">
      {COACH_QUICK_REPLIES.map((reply) => (
        <button key={reply} type="button" className="g-chip min-h-9" disabled={disabled} onClick={() => onPick(t(reply))}>
          {t(reply)}
        </button>
      ))}
    </div>
  );
}

export function WorkoutThread({ kind, id, athleteEmail, viewer, onUnreadChange, embedded = false, onSent, athleteName, fullScreen = false }: WorkoutThreadProps) {
  const isAthlete = viewer.role === 'athlete';
  const headingId = useId();
  const composerId = useId();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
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
  // Screenshots of messages still sending (or failed), so a retry can upload them again.
  const pendingImagesRef = useRef(new Map<string, Blob>());
  const [now, setNow] = useState(() => new Date());
  const listRef = useRef<HTMLUListElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const stickToBottomRef = useRef(true);
  const messagesRef = useRef<ThreadMessage[]>([]);
  messagesRef.current = messages;
  const activeKey = `${kind}:${id}:${athleteEmail}`;
  const activeKeyRef = useRef(activeKey);
  activeKeyRef.current = activeKey;

  const applyThread = useCallback((thread: WorkoutThreadDto) => {
    setMessages((current) => mergeServerComments(thread.comments, current));
    setUnreadCount(thread.unreadCount);
    setLimits({ maxComments: thread.maxComments || 50 });
    onUnreadChange?.(thread.unreadCount);
  }, [onUnreadChange]);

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
    setDraft('');
    setEditingId(null);
    setAttachment(null);
    void load(false);
  }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fresh when the tab comes back; the clock also ticks so "5 minutes ago" and the edit window stay true.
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

  useEffect(() => {
    const list = listRef.current;
    if (list && stickToBottomRef.current) list.scrollTop = list.scrollHeight;
  }, [messages.length, loading]);

  const rows = useMemo(() => buildThreadRows(messages, unreadCount), [messages, unreadCount]);
  const confirmedCount = messages.filter((message) => !message.status).length;
  const atCap = confirmedCount >= limits.maxComments;

  const send = useCallback(async (clientId: string, text: string) => {
    const requested = activeKeyRef.current;
    try {
      const image = pendingImagesRef.current.get(clientId);
      const imageKey = image ? await uploadWorkoutCommentImage(kind, id, athleteEmail, image) : undefined;
      const saved = await postWorkoutComment(kind, id, athleteEmail, text, imageKey);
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
    const optimistic = makeOptimisticMessage(result.text, viewer, new Date(), clientId, attachment?.previewUrl);
    stickToBottomRef.current = true;
    setMessages((current) => [...current, optimistic]);
    setDraft('');
    if (composerRef.current) composerRef.current.style.height = '';
    setAttachment(null);
    void send(clientId, result.text);
  };

  const retry = (message: ThreadMessage) => {
    if (!message.clientId) return;
    setMessages((current) => retryOptimistic(current, message.clientId as string));
    void send(message.clientId, message.text);
  };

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

  const nearLimit = draft.length >= COMMENT_NEAR_LIMIT;
  const heading = isAthlete ? t('Conversation with your coach') : t('Conversation with the athlete');
  const emptyPrompt = isAthlete ? t('Ask your coach a question about this workout.') : t('Start the conversation: leave the athlete a note about this workout.');

  const bare = embedded || fullScreen;
  const Shell = bare ? 'div' : GlassCard;
  const shellProps = bare
    ? { className: cn('flex min-w-0 flex-col gap-3', fullScreen && 'min-h-0 flex-1'), 'data-testid': 'workout-thread' }
    : { as: 'section' as const, id: WORKOUT_THREAD_ID, 'aria-labelledby': headingId, className: 'flex min-w-0 scroll-mt-4 flex-col gap-3', 'data-testid': 'workout-thread' };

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
        <p role="status" className="g-small g-muted m-0">{t('Loading the conversation…')}</p>
      ) : loadError ? (
        <div className="flex flex-wrap items-center gap-3" role="alert">
          <p className="g-small m-0 text-missed">{loadError}</p>
          <button type="button" className="g-btn g-btn-sm" onClick={() => void load(false)}>{t('Retry')}</button>
        </div>
      ) : (
        <>
          {rows.length === 0 ? (
            <div className={cn('flex flex-col items-center gap-1 rounded-[14px] border border-dashed border-[var(--g-hair)] px-4 py-6 text-center', fullScreen && 'my-auto')} data-testid="thread-empty">
              <MessageCircle aria-hidden="true" className="h-6 w-6 text-g-muted" />
              <p className="g-body m-0 text-g-text-2">{emptyPrompt}</p>
            </div>
          ) : (
            <ul
              ref={listRef}
              className={cn(
                'm-0 flex min-w-0 list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-0 px-0.5',
                fullScreen ? 'min-h-0 flex-1 [&>:first-child]:mt-auto' : embedded ? 'max-h-[min(34dvh,22rem)] lg:max-h-[min(58dvh,36rem)]' : 'max-h-[min(60vh,32rem)]',
              )}
              aria-label={t('Messages')}
              aria-live="polite"
              onScroll={(event) => {
                const el = event.currentTarget;
                stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
              }}
              data-testid="thread-list"
            >
              {rows.map(({ message, showAuthor, showUnreadDivider, startsDay, endsGroup }) => (
                <Fragment key={message.clientId ?? message.id}>
                  {startsDay ? <DaySeparator label={formatCommentDay(message.createdAt, now)} /> : null}
                  {showUnreadDivider ? <UnreadDivider /> : null}
                  {editingId === message.id ? (
                    <li className="flex min-w-0 flex-col gap-2 self-stretch" data-testid="comment-edit">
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
                    <li className="flex min-w-0 flex-wrap items-center gap-2 self-stretch rounded-[14px] border border-[var(--g-hair)] p-3" data-testid="comment-delete-confirm">
                      <span className="g-small text-g-text">{t('Delete this message?')}</span>
                      <button type="button" className="g-btn g-btn-sm" onClick={() => void remove(message)} disabled={editBusy}>{t('Delete')}</button>
                      <button type="button" className="g-btn g-btn-sm" onClick={() => setConfirmDeleteId(null)} disabled={editBusy}>{t('Keep')}</button>
                    </li>
                  ) : (
                    <CommentBubble
                      message={message}
                      showAuthor={showAuthor}
                      endsGroup={endsGroup}
                      // The athlete's other side is always their coach (named in the header); a coach sees who wrote.
                      showName={!isAthlete && showAuthor}
                      now={now}
                      onRetry={() => retry(message)}
                      onDiscard={() => {
                        pendingImagesRef.current.delete(message.clientId as string);
                        if (message.localImageUrl) URL.revokeObjectURL(message.localImageUrl);
                        setMessages((current) => discardOptimistic(current, message.clientId as string));
                      }}
                      onEdit={() => startEdit(message)}
                      onDelete={() => setConfirmDeleteId(message.id)}
                    />
                  )}
                </Fragment>
              ))}
            </ul>
          )}

          <form
            className={cn('flex min-w-0 flex-col gap-2', fullScreen && 'shrink-0')}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            data-testid="thread-composer"
          >
            {!isAthlete ? <QuickReplies onPick={(text) => { setDraft(text); setComposeError(''); }} disabled={atCap} /> : null}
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
            <div className="flex min-w-0 items-end gap-2">
              {!isAthlete ? (
                <button
                  type="button"
                  className="g-btn h-12 w-12 shrink-0 justify-center rounded-full p-0"
                  onClick={() => setCaptureOpen(true)}
                  disabled={atCap}
                  aria-label={t("Capture the athlete's screen")}
                  title={t("Capture the athlete's screen")}
                  data-testid="composer-capture"
                >
                  <Camera aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : null}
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
                  el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
                }}
                onKeyDown={(event) => {
                  // Ctrl/Cmd+Enter sends; plain Enter keeps writing (a phone keyboard has no Shift).
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    submit();
                  }
                }}
                placeholder={atCap ? t('This conversation is full.') : t('Write a message…')}
                className="g-input g-composer-input min-h-12 min-w-0 flex-1 resize-none"
                disabled={atCap}
              />
              <button
                type="submit"
                className="g-send-btn grid h-12 w-12 shrink-0 place-items-center rounded-full border-0 p-0"
                disabled={atCap || !canSendComment(draft, Boolean(attachment))}
                aria-label={t('Send')}
              >
                <Send aria-hidden="true" className="h-5 w-5 rtl:-scale-x-100" />
              </button>
            </div>
            {composeError || nearLimit ? (
              <div className="flex min-w-0 items-center justify-between gap-3">
                {composeError ? <p role="alert" className="g-small m-0 text-missed">{composeError}</p> : <span />}
                {nearLimit ? <span className="g-small g-muted shrink-0">{draft.length}/{COMMENT_MAX}</span> : null}
              </div>
            ) : null}
          </form>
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

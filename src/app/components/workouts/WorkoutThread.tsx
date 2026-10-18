// Coach <-> athlete conversation on one workout (TrainingPeaks-style comments). Chat bubbles, optimistic
// send with retry, edit/delete of your own message for 15 minutes, unread divider, coach quick replies.
// Shown on workout details (kind "activity") and scheduled workout details (kind "assignment").
import { t } from '../../i18n/i18n.ts';
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, MessageCircle, Pencil, RotateCw, Send, Trash2, X } from 'lucide-react';
import type { WorkoutThreadDto, WorkoutThreadKind } from '../../api/contracts';
import {
  deleteWorkoutComment,
  editWorkoutComment,
  fetchWorkoutThread,
  markWorkoutThreadRead,
  postWorkoutComment,
} from '../../api/workout-threads';
import { toApiError } from '../../api/client';
import { GlassCard } from '../glass/GlassCard';
import { GlassAvatar } from '../glass/GlassAvatar';
import { cn } from '../ui/utils';
import {
  COACH_QUICK_REPLIES,
  COMMENT_MAX,
  COMMENT_NEAR_LIMIT,
  buildThreadRows,
  canEditComment,
  canSendComment,
  discardOptimistic,
  editMinutesLeft,
  failOptimistic,
  formatCommentFullTime,
  formatCommentTime,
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
};

/** One bubble. Pure presentation, so it can be rendered on its own. */
export function CommentBubble({
  message,
  showAuthor,
  now,
  onRetry,
  onDiscard,
  onEdit,
  onDelete,
}: {
  message: ThreadMessage;
  showAuthor: boolean;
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
  return (
    <li
      className={cn('flex min-w-0 max-w-[92%] flex-col gap-1 sm:max-w-[80%]', mine ? 'self-end rtl:self-start' : 'self-start rtl:self-end')}
      data-testid="comment-bubble"
      data-author-role={message.authorRole}
      data-mine={mine ? 'true' : 'false'}
    >
      {showAuthor ? (
        <div className={cn('flex min-w-0 items-center gap-2', mine && 'flex-row-reverse rtl:flex-row')}>
          <GlassAvatar name={message.authorName} imageUrl={message.authorImageUrl} size="sm" />
          <span className="g-small min-w-0 truncate font-semibold text-g-text">{mine ? t('You') : message.authorName}</span>
          <span className="g-small shrink-0 rounded-full border border-[var(--g-hair)] px-2 text-g-muted">{isCoach ? t('Coach') : t('Athlete')}</span>
        </div>
      ) : null}
      <div
        className={cn(
          // Messenger-style bubbles: mine on the accent gradient with a tail at the bottom-right, theirs on a
          // light frosted surface with a tail at the bottom-left. The coach's surface carries the periwinkle
          // "plan" tint so the two voices read apart even without the author line.
          'min-w-0 whitespace-pre-wrap break-words rounded-[18px] px-3.5 py-2.5 text-[15px] leading-relaxed shadow-[0_1px_2px_rgba(0,0,0,0.35)]',
          mine
            ? 'rounded-br-[6px] [background:var(--g-grad)] text-[var(--g-on-accent)]'
            : isCoach
              ? 'rounded-bl-[6px] bg-[rgba(147,164,255,0.16)] text-g-text shadow-[inset_0_0_0_1px_rgba(147,164,255,0.28)]'
              : 'rounded-bl-[6px] bg-[rgba(255,255,255,0.15)] text-g-text shadow-[inset_0_0_0_1px_rgba(255,255,255,0.20)]',
          sending && 'opacity-70',
          failed && 'ring-2 ring-missed',
        )}
        data-testid="comment-text"
      >
        {message.text}
      </div>
      <div className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1', mine && 'justify-end rtl:justify-start')}>
        {failed ? (
          <span role="alert" className="g-small inline-flex items-center gap-1 text-missed">
            <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
            {message.error || t('Not sent')}
          </span>
        ) : sending ? (
          <span className="g-small g-muted">{t('Sending…')}</span>
        ) : (
          <time className="g-small g-muted" dateTime={message.createdAt} title={formatCommentFullTime(message.createdAt)}>
            {formatCommentTime(message.createdAt, now)}
            {message.editedAt ? ` · ${t('edited')}` : ''}
          </time>
        )}
        {failed ? (
          <>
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

export function WorkoutThread({ kind, id, athleteEmail, viewer, onUnreadChange, embedded = false, onSent }: WorkoutThreadProps) {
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
  const [now, setNow] = useState(() => new Date());
  const listRef = useRef<HTMLUListElement | null>(null);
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
      const saved = await postWorkoutComment(kind, id, athleteEmail, text);
      if (activeKeyRef.current !== requested) return;
      setMessages((current) => resolveOptimistic(current, clientId, saved));
      onSent?.();
    } catch (error) {
      if (activeKeyRef.current !== requested) return;
      setMessages((current) => failOptimistic(current, clientId, toApiError(error).message || t('Not sent')));
    }
  }, [athleteEmail, id, kind, onSent]);

  const submit = () => {
    const result = validateComment(draft);
    if (!result.ok) {
      setComposeError(result.error);
      return;
    }
    if (atCap) return;
    setComposeError('');
    const optimistic = makeOptimisticMessage(result.text, viewer, new Date(), newClientId());
    stickToBottomRef.current = true;
    setMessages((current) => [...current, optimistic]);
    setDraft('');
    void send(optimistic.clientId as string, result.text);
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
    const result = validateComment(editDraft);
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

  const Shell = embedded ? 'div' : GlassCard;
  const shellProps = embedded
    ? { className: 'flex min-w-0 flex-col gap-3', 'data-testid': 'workout-thread' }
    : { as: 'section' as const, id: WORKOUT_THREAD_ID, 'aria-labelledby': headingId, className: 'flex min-w-0 scroll-mt-4 flex-col gap-3', 'data-testid': 'workout-thread' };

  return (
    <Shell {...(shellProps as Record<string, unknown>)}>
      {embedded ? null : (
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
            <div className="flex flex-col items-center gap-1 rounded-[14px] border border-dashed border-[var(--g-hair)] px-4 py-6 text-center" data-testid="thread-empty">
              <MessageCircle aria-hidden="true" className="h-6 w-6 text-g-muted" />
              <p className="g-body m-0 text-g-text-2">{emptyPrompt}</p>
            </div>
          ) : (
            <ul
              ref={listRef}
              className={cn('m-0 flex min-w-0 list-none flex-col gap-2.5 overflow-y-auto p-0 pe-1', embedded ? 'max-h-[min(34dvh,22rem)] lg:max-h-[min(58dvh,36rem)]' : 'max-h-[min(60vh,32rem)]')}
              aria-label={t('Messages')}
              aria-live="polite"
              onScroll={(event) => {
                const el = event.currentTarget;
                stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
              }}
              data-testid="thread-list"
            >
              {rows.map(({ message, showAuthor, showUnreadDivider }) => (
                <Fragment key={message.clientId ?? message.id}>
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
                        <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => void saveEdit(message)} disabled={editBusy || !canSendComment(editDraft)}>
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
                      now={now}
                      onRetry={() => retry(message)}
                      onDiscard={() => setMessages((current) => discardOptimistic(current, message.clientId as string))}
                      onEdit={() => startEdit(message)}
                      onDelete={() => setConfirmDeleteId(message.id)}
                    />
                  )}
                </Fragment>
              ))}
            </ul>
          )}

          <form
            className="flex min-w-0 flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
            data-testid="thread-composer"
          >
            {!isAthlete ? <QuickReplies onPick={(text) => { setDraft(text); setComposeError(''); }} disabled={atCap} /> : null}
            <label className="sr-only" htmlFor={composerId}>{t('Write a message')}</label>
            <div className="flex min-w-0 items-end gap-2">
              <textarea
                id={composerId}
                rows={2}
                maxLength={COMMENT_MAX}
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (composeError) setComposeError('');
                }}
                onKeyDown={(event) => {
                  // Ctrl/Cmd+Enter sends; plain Enter keeps writing (a phone keyboard has no Shift).
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    submit();
                  }
                }}
                placeholder={atCap ? t('This conversation is full.') : t('Write a message…')}
                className="g-input min-h-[52px] min-w-0 flex-1 resize-y"
                disabled={atCap}
              />
              <button
                type="submit"
                className="g-btn g-btn-accent h-11 w-11 shrink-0 justify-center p-0"
                disabled={atCap || !canSendComment(draft)}
                aria-label={t('Send')}
              >
                <Send aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
              </button>
            </div>
            <div className="flex min-w-0 items-center justify-between gap-3">
              {composeError ? <p role="alert" className="g-small m-0 text-missed">{composeError}</p> : <span />}
              {nearLimit ? <span className="g-small g-muted shrink-0">{draft.length}/{COMMENT_MAX}</span> : null}
            </div>
          </form>
        </>
      )}
    </Shell>
  );
}

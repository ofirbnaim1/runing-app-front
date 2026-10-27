// The athlete's Messages tab: every conversation with the coach, one row per workout, like a WhatsApp chat
// list (workout, last message, time, unread counter), newest first. A tap opens the conversation full screen
// (?thread=kind:id, so the phone's back gesture closes it): one header row with the workout and a "To the
// workout" chip, then the bubbles at once.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, ChevronLeft, MessageCircle, Search } from 'lucide-react';
import type { CoachConversationDto } from '../api/contracts';
import { toApiError } from '../api/client';
import { fetchAthleteConversations } from '../api/workout-threads';
import {
  GlassCard,
  GlassEmptyState,
  GlassErrorState,
  GlassLoadingState,
  PageHeader,
} from '../components/glass';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { cn } from '../components/ui/utils';
import { t } from '../i18n/i18n.ts';
import { MESSAGES_PATH } from '../navigation/primaryNavigation.ts';
import { useSession } from '../session-provider';
import {
  announceConversationsChanged,
  athleteLastMessageText,
  athleteWorkoutRoute,
  conversationTitle,
  filterConversationsByWorkout,
  formatChatTime,
  markRowRead,
  refOf,
  sameConversation,
  type ConversationRef,
} from '../utils/conversations.ts';

const LIST_LIMIT = 60;
const REFRESH_MS = 60_000;
const THREAD_PARAM = 'thread';

/** `?thread=assignment:<id>` / `activity:<id>` -> the conversation to open; anything else -> none. */
function parseThreadParam(value: string | null, athleteEmail: string): ConversationRef | null {
  const match = /^(assignment|activity):(.+)$/.exec(value ?? '');
  return match && athleteEmail ? { kind: match[1] as ConversationRef['kind'], id: match[2], athleteEmail } : null;
}

/**
 * The open conversation, full screen on the phone (above the bottom bar) and a centred panel on a desktop.
 * One header row: back, the workout, and a 36px "To the workout" chip; the bubbles start right under it.
 */
function ConversationScreen({
  selected,
  item,
  onClose,
  onRead,
  onSent,
}: {
  selected: ConversationRef;
  item: CoachConversationDto | null;
  onClose: () => void;
  onRead: () => void;
  onSent: () => void;
}) {
  const title = item ? conversationTitle(item) : t('Messages');
  // "Back" from the workout returns to this conversation, not only to the list.
  const route = item ? athleteWorkoutRoute(item, { to: `${MESSAGES_PATH}?${THREAD_PARAM}=${encodeURIComponent(`${selected.kind}:${selected.id}`)}`, label: t('Messages') }) : null;

  // The page under the conversation must not scroll with it.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  // iOS keeps 100dvh when the keyboard opens: follow the visual viewport so the composer stays above it.
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || window.matchMedia('(min-width: 1024px)').matches) return undefined;
    const fit = () => {
      const el = sectionRef.current;
      if (!el) return;
      el.style.height = `${viewport.height}px`;
      el.style.transform = viewport.offsetTop ? `translateY(${viewport.offsetTop}px)` : '';
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 lg:grid lg:place-items-center lg:bg-[rgba(4,6,10,0.6)] lg:backdrop-blur-sm" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section
        ref={sectionRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="g-conversation flex h-[100dvh] min-w-0 flex-col bg-[var(--g-bg)] lg:h-[min(82dvh,760px)] lg:w-[min(640px,92vw)] lg:overflow-hidden lg:rounded-[24px] lg:border lg:border-[var(--g-hair)]"
        data-testid="message-conversation"
      >
        <header className="flex min-w-0 shrink-0 items-center gap-2 border-b border-[var(--g-hair-soft)] pt-safe px-2 pb-2 lg:mt-2">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Back to {label}', { label: t('Messages') })}
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-transparent text-g-text-2 hover:bg-white/[0.06] hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
            data-testid="message-back"
          >
            <ArrowLeft aria-hidden="true" className="h-5 w-5 rtl:rotate-180" />
          </button>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[rgba(227,160,255,0.16)] text-g-accent" aria-hidden="true">
            <MessageCircle className="h-5 w-5" />
          </span>
          <h2 className="t-body m-0 min-w-0 flex-1 truncate font-bold text-g-text" data-testid="message-title">{title}</h2>
          {route ? (
            <Link
              to={route.to}
              state={route.state}
              className="me-1 inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full border border-[rgba(227,160,255,0.35)] bg-[rgba(227,160,255,0.14)] ps-3 pe-2 t-small font-semibold text-g-accent no-underline hover:bg-[rgba(227,160,255,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
              data-testid="message-open-workout"
            >
              {t('To the workout')}
              <ChevronLeft aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />
            </Link>
          ) : null}
        </header>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col px-3 pb-[calc(env(safe-area-inset-bottom)+10px)] pt-2 lg:pb-3">
          <WorkoutThreadSection
            key={`${selected.kind}:${selected.id}`}
            kind={selected.kind}
            id={selected.id}
            athleteEmail={selected.athleteEmail}
            fullScreen
            onUnreadChange={(count) => { if (count === 0) onRead(); }}
            onSent={onSent}
          />
        </div>
      </section>
    </div>
  );
}

function MessageRow({ item, onOpen }: { item: CoachConversationDto; onOpen: () => void }) {
  const unread = item.unreadCount > 0;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-[72px] w-full min-w-0 items-center gap-3 rounded-[14px] bg-transparent px-3 py-2.5 text-start text-inherit hover:bg-[rgba(255,255,255,0.05)]"
        data-testid="message-row"
        data-unread={unread ? 'true' : 'false'}
      >
        <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-full', unread ? 'bg-[rgba(227,160,255,0.16)] text-g-accent' : 'bg-[rgba(255,255,255,0.07)] text-g-text-2')} aria-hidden="true">
          <MessageCircle className="h-5 w-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className={cn('t-body min-w-0 flex-1 truncate text-g-text', unread ? 'font-bold' : 'font-semibold')}>{conversationTitle(item)}</span>
            <time className={cn('t-caption shrink-0 tabular-nums', unread ? 'font-semibold text-g-accent' : 'text-g-muted')} dateTime={item.lastActivityAt}>{formatChatTime(item.lastActivityAt)}</time>
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn('t-small min-w-0 flex-1 truncate', unread ? 'text-g-text' : 'text-g-text-2')}>{athleteLastMessageText(item)}</span>
            {unread ? (
              <span
                className="inline-flex h-[20px] min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[var(--g-accent)] px-1.5 t-caption font-extrabold leading-none text-[#1a1022] tabular-nums"
                aria-label={t('{count} unread', { count: item.unreadCount })}
              >
                {item.unreadCount}
              </span>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}

export function Messages() {
  const { athleteEmail } = useSession();
  const [items, setItems] = useState<CoachConversationDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const selected = useMemo(() => parseThreadParam(searchParams.get(THREAD_PARAM), athleteEmail || ''), [searchParams, athleteEmail]);
  // Opened from the list here: back steps through history; opened by a link: back drops the parameter.
  const openedHereRef = useRef(false);
  const open = useCallback((item: CoachConversationDto) => {
    openedHereRef.current = true;
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set(THREAD_PARAM, `${item.kind}:${item.workoutId}`);
      return next;
    });
  }, [setSearchParams]);
  const close = useCallback(() => {
    if (openedHereRef.current) {
      openedHereRef.current = false;
      navigate(-1);
      return;
    }
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete(THREAD_PARAM);
      return next;
    }, { replace: true });
  }, [navigate, setSearchParams]);

  const load = useCallback(async (silent: boolean) => {
    if (!athleteEmail) return;
    if (!silent) { setStatus('loading'); setError(''); }
    try {
      const result = await fetchAthleteConversations(athleteEmail, LIST_LIMIT);
      setItems(result.items ?? []);
      setStatus('ready');
    } catch (err) {
      if (!silent) { setError(toApiError(err).message); setStatus('error'); }
    }
  }, [athleteEmail]);

  useEffect(() => { void load(false); }, [load]);

  // Fresh when the app comes back and every minute, so a new coach message shows without a reload.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void load(true); };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [load]);

  const sorted = useMemo(() => [...items].sort((left, right) => (right.lastActivityAt || '').localeCompare(left.lastActivityAt || '')), [items]);
  const visible = useMemo(() => filterConversationsByWorkout(sorted, query), [sorted, query]);
  const selectedItem = selected ? items.find((item) => sameConversation(refOf(item), selected)) ?? null : null;

  const handleRead = useCallback(() => {
    if (!selected) return;
    setItems((current) => markRowRead(current, selected));
    announceConversationsChanged();
  }, [selected]);
  const handleSent = useCallback(() => {
    void load(true);
    announceConversationsChanged();
  }, [load]);

  return (
    <div className="app-screen g-page-stack flex min-w-0 flex-col px-4 pb-6 pt-safe lg:px-0 lg:pb-2 lg:pt-0" data-testid="messages-screen">
      <PageHeader eyebrow={t('Conversations with the coach')} title={t('Messages')} />

      {status === 'loading' ? <GlassLoadingState label={t('Loading the messages…')} /> : null}
      {status === 'error' ? <GlassErrorState title={t('Could not load the messages.')} description={error} onRetry={() => void load(false)} /> : null}

      {status === 'ready' && items.length === 0 ? (
        <GlassEmptyState
          icon={<MessageCircle />}
          title={t('No messages yet')}
          description={t('When your coach writes about a workout, the conversation appears here.')}
        />
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <>
          <label className="g-search min-w-0">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t('Search a workout')}</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('Search a workout')}
              className="text-base"
              data-testid="messages-search"
            />
          </label>
          <GlassCard padding="sm" className="min-w-0" data-testid="messages-list">
            {visible.length === 0 ? (
              <p className="t-small m-0 px-2 py-6 text-center text-g-muted">{t('No workout matches the search.')}</p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label={t('Messages')}>
                {visible.map((item) => (
                  <MessageRow key={item.threadKey} item={item} onOpen={() => open(item)} />
                ))}
              </ul>
            )}
          </GlassCard>
        </>
      ) : null}

      {selected ? <ConversationScreen selected={selected} item={selectedItem} onClose={close} onRead={handleRead} onSent={handleSent} /> : null}
    </div>
  );
}

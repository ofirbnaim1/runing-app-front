// The athlete's Messages tab: every conversation with the coach, one row per workout, like a WhatsApp chat
// list (workout, last message, time, unread counter), newest first. A tap opens the conversation in a sheet;
// "To the workout" opens the run or the planned workout.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpLeft, MessageCircle, Search } from 'lucide-react';
import type { CoachConversationDto } from '../api/contracts';
import { toApiError } from '../api/client';
import { fetchAthleteConversations } from '../api/workout-threads';
import {
  BottomSheet,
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
  const [selected, setSelected] = useState<ConversationRef | null>(null);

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

  const route = selectedItem ? athleteWorkoutRoute(selectedItem, { to: MESSAGES_PATH, label: t('Messages') }) : null;

  return (
    <div className="app-screen g-page-stack flex min-w-0 flex-col px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:px-0 lg:pb-2 lg:pt-0" data-testid="messages-screen">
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
                  <MessageRow key={item.threadKey} item={item} onOpen={() => setSelected(refOf(item))} />
                ))}
              </ul>
            )}
          </GlassCard>
        </>
      ) : null}

      <BottomSheet
        open={Boolean(selected)}
        onOpenChange={(next) => { if (!next) setSelected(null); }}
        title={selectedItem ? conversationTitle(selectedItem) : t('Messages')}
        size="lg"
        data-testid="message-sheet"
      >
        {selected ? (
          <div className="flex min-w-0 flex-col gap-3">
            {route ? (
              <Link to={route.to} state={route.state} className="g-btn g-btn-sm self-start" data-testid="message-open-workout">
                {t('To the workout')}
                <ArrowUpLeft aria-hidden="true" className="h-4 w-4" />
              </Link>
            ) : null}
            <WorkoutThreadSection
              key={`${selected.kind}:${selected.id}`}
              kind={selected.kind}
              id={selected.id}
              athleteEmail={selected.athleteEmail}
              embedded
              onUnreadChange={(count) => { if (count === 0) handleRead(); }}
              onSent={handleSent}
            />
          </div>
        ) : null}
      </BottomSheet>
    </div>
  );
}

// C2 "שיחות": one inbox for every workout conversation of the coach's athletes, from any screen (the
// top-bar icon). A row per conversation (athlete, workout, last message, time, unread counter), unread first
// then newest. A tap opens the thread: a bottom sheet on a phone, a second column on a desktop. "לאימון" opens
// the run. A link can open one conversation directly:
//   /planning/conversations?athleteEmail=<email>&kind=assignment|activity&id=<assignedWorkoutId|activityId>
// (see buildConversationUrl in utils/conversations.ts).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { ArrowUpLeft, MessageCircle } from 'lucide-react';
import type { CoachConversationDto } from '../api/contracts';
import { toApiError } from '../api/client';
import { fetchCoachConversations } from '../api/workout-threads';
import {
  BottomSheet,
  GlassAvatar,
  GlassCard,
  GlassEmptyState,
  GlassErrorState,
  GlassLoadingState,
  PageHeader,
  SegmentedControl,
} from '../components/glass';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { ConversationHeader } from '../components/workouts/ConversationHeader';
import { useWideScreen } from '../components/workouts/useWideScreen';
import { t } from '../i18n/i18n.ts';
import { cn } from '../components/ui/utils';
import { formatRelativeTime } from '../utils/coachInbox.ts';
import {
  CONVERSATIONS_CHANGED_EVENT,
  CONVERSATIONS_PATH,
  announceConversationsChanged,
  buildConversationUrl,
  conversationTitle,
  countUnreadConversations,
  lastMessageText,
  markRowRead,
  parseConversationRef,
  refOf,
  sameConversation,
  sortConversations,
  workoutRouteFor,
  type ConversationRef,
} from '../utils/conversations.ts';
import { FitOneLine } from '../components/brand/FitOneLine';

type Filter = 'all' | 'unread';
const LIST_LIMIT = 60;
const REFRESH_MS = 60_000;
function ConversationRow({ item, selected, onOpen }: { item: CoachConversationDto; selected: boolean; onOpen: () => void }) {
  const unread = item.unreadCount > 0;
  const when = formatRelativeTime(item.lastActivityAt) || '';
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex min-h-[64px] w-full min-w-0 items-center gap-3 rounded-[14px] bg-transparent px-3 py-2.5 text-start text-inherit',
          selected ? 'bg-[rgba(255,255,255,0.10)]' : 'hover:bg-[rgba(255,255,255,0.05)]',
        )}
        data-testid="conversation-row"
        data-unread={unread ? 'true' : 'false'}
      >
        <GlassAvatar name={item.athleteName} email={item.athleteEmail} size="md" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-2">
            <FitOneLine className={cn('t-body flex-1', unread ? 'font-bold text-g-text' : 'font-semibold text-g-text')}>{item.athleteName}</FitOneLine>
            <time className="t-caption shrink-0 text-g-muted" dateTime={item.lastActivityAt}>{when}</time>
          </span>
          <span className="t-small min-w-0 truncate text-g-muted">{conversationTitle(item)}</span>
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn('t-small min-w-0 flex-1 truncate', unread ? 'text-g-text' : 'text-g-text-2')}>{lastMessageText(item)}</span>
            {unread ? (
              <span
                className="inline-flex h-[20px] min-w-[20px] shrink-0 items-center justify-center rounded-full [background:var(--g-grad)] px-1.5 t-caption font-bold leading-none text-[var(--g-on-accent)] tabular-nums"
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

function ConversationPanel({
  conversationRef,
  item,
  onRead,
  onSent,
  compact = false,
}: {
  /** In the phone sheet the athlete is already the sheet title. */
  compact?: boolean;
  conversationRef: ConversationRef;
  item: CoachConversationDto | null;
  onRead: () => void;
  onSent: () => void;
}) {
  const location = useLocation();
  const back = { to: `${location.pathname}${location.search}`, label: t('Conversations') };
  // A link may open a thread that is not in the list yet: the workout link still works from the ref alone.
  const source: CoachConversationDto = item ?? {
    threadKey: '', kind: conversationRef.kind, workoutId: conversationRef.id, athleteId: '', athleteEmail: conversationRef.athleteEmail,
    athleteName: '', workoutTitle: null, workoutDate: null, lastMessage: { preview: '', authorRole: 'athlete', authorName: '', createdAt: '' },
    lastActivityAt: '', commentCount: 0, unreadCount: 0,
  };
  const route = workoutRouteFor(source, back);

  if (!compact) {
    // The desktop pane, like WhatsApp Web: the head, then the bubbles filling the height and the composer at the bottom.
    return (
      <div className="flex h-full min-h-0 min-w-0 flex-col" data-testid="conversation-panel">
        <ConversationHeader
          name={item?.athleteName || conversationRef.athleteEmail}
          email={conversationRef.athleteEmail}
          title={item ? conversationTitle(item) : t('Conversation with the athlete')}
          date={item?.workoutDate}
          route={route}
          className="pt-2"
        />
        <WorkoutThreadSection
          kind={conversationRef.kind}
          id={conversationRef.id}
          athleteEmail={conversationRef.athleteEmail}
          fullScreen
          athleteName={item?.athleteName}
          onUnreadChange={(count) => { if (count === 0) onRead(); }}
          onSent={onSent}
        />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="conversation-panel">
      <div className="flex min-w-0 items-center justify-between gap-3">
        {item ? <span className="t-body min-w-0 truncate font-semibold text-g-text">{conversationTitle(item)}</span> : <span />}
        <Link to={route.to} state={route.state} className="g-btn g-btn-sm shrink-0" data-testid="conversation-open-workout">
          {t('To the workout')}
          <ArrowUpLeft aria-hidden="true" className="h-4 w-4" />
        </Link>
      </div>
      <WorkoutThreadSection
        kind={conversationRef.kind}
        id={conversationRef.id}
        athleteEmail={conversationRef.athleteEmail}
        embedded
        athleteName={item?.athleteName}
        onUnreadChange={(count) => { if (count === 0) onRead(); }}
        onSent={onSent}
      />
    </div>
  );
}

export function PlanningConversations() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const wide = useWideScreen();
  const [items, setItems] = useState<CoachConversationDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const selected = useMemo(() => parseConversationRef(params), [params]);

  const load = useCallback(async (silent: boolean) => {
    if (!silent) { setStatus('loading'); setError(''); }
    try {
      const result = await fetchCoachConversations(LIST_LIMIT);
      setItems(result.items ?? []);
      setStatus('ready');
    } catch (err) {
      if (!silent) { setError(toApiError(err).message); setStatus('error'); }
    }
  }, []);

  useEffect(() => { void load(false); }, [load]);

  // Fresh when the tab comes back and every minute, so a new athlete message shows without a reload.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void load(true); };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [load]);

  const sorted = useMemo(() => sortConversations(items), [items]);
  const unreadTotal = useMemo(() => countUnreadConversations(items), [items]);
  const visible = filter === 'unread' ? sorted.filter((item) => item.unreadCount > 0 || sameConversation(refOf(item), selected)) : sorted;
  const selectedItem = selected ? items.find((item) => sameConversation(refOf(item), selected)) ?? null : null;

  const open = (ref: ConversationRef) => navigate(buildConversationUrl(ref), { replace: Boolean(selected) });
  const close = () => navigate(CONVERSATIONS_PATH, { replace: true });

  const handleRead = useCallback(() => {
    if (!selected) return;
    setItems((current) => markRowRead(current, selected));
    announceConversationsChanged();
  }, [selected]);
  const handleSent = useCallback(() => {
    void load(true);
    announceConversationsChanged();
  }, [load]);

  const subtitle = unreadTotal === 0
    ? t('No unread conversations')
    : unreadTotal === 1 ? t('One unread conversation') : t('{count} unread conversations', { count: unreadTotal });

  const list = (
    <GlassCard padding="sm" className="flex min-w-0 flex-col gap-2" data-testid="conversations-list">
      <SegmentedControl<Filter>
        ariaLabel={t('Filter conversations')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: t('All') },
          { value: 'unread', label: unreadTotal > 0 ? t('Unread ({count})', { count: unreadTotal }) : t('Unread') },
        ]}
        className="g-seg-chips"
      />
      {visible.length === 0 ? (
        <p className="t-small m-0 px-2 py-6 text-center text-g-muted">{t('No unread conversations')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label={t('Conversations')}>
          {visible.map((item) => (
            <ConversationRow key={`${item.athleteId}:${item.threadKey}`} item={item} selected={sameConversation(refOf(item), selected)} onOpen={() => open(refOf(item))} />
          ))}
        </ul>
      )}
    </GlassCard>
  );

  const panel = selected ? (
    <ConversationPanel key={`${selected.kind}:${selected.id}:${selected.athleteEmail}`} conversationRef={selected} item={selectedItem} onRead={handleRead} onSent={handleSent} compact={!wide} />
  ) : null;

  return (
    <div className="g-page-stack pt-safe flex min-w-0 flex-col" data-testid="planning-conversations">
      <PageHeader title={t('Conversations')} subtitle={status === 'ready' ? subtitle : undefined} />

      {status === 'loading' ? <GlassLoadingState label={t('Loading the conversations…')} /> : null}
      {status === 'error' ? <GlassErrorState title={t('Could not load the conversations.')} description={error} onRetry={() => void load(false)} /> : null}

      {status === 'ready' && items.length === 0 && !selected ? (
        <GlassEmptyState
          icon={<MessageCircle />}
          title={t('No conversations yet')}
          description={t('When an athlete writes about a workout, the conversation appears here.')}
        />
      ) : null}

      {status === 'ready' && (items.length > 0 || selected) ? (
        wide ? (
          <div className="grid h-[calc(100dvh-11rem)] min-h-[520px] min-w-0 grid-cols-[minmax(320px,380px)_1fr] gap-4">
            <div className="min-h-0 min-w-0 overflow-y-auto">{list}</div>
            {panel ? (
              <GlassCard padding="none" className="flex min-h-0 min-w-0 flex-col overflow-hidden" data-testid="conversation-pane">{panel}</GlassCard>
            ) : (
              <GlassEmptyState icon={<MessageCircle />} title={t('Choose a conversation')} description={t('The conversation opens here, next to the list.')} />
            )}
          </div>
        ) : (
          <>
            {list}
            <BottomSheet
              open={Boolean(selected)}
              onOpenChange={(next) => { if (!next) close(); }}
              title={selectedItem?.athleteName || t('Conversation with the athlete')}
              size="lg"
              data-testid="conversation-sheet"
            >
              {panel}
            </BottomSheet>
          </>
        )
      ) : null}
    </div>
  );
}

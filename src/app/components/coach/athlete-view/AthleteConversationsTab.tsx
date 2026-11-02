import { MessageCircle, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { CoachConversationDto, WorkoutThreadKind } from '../../../api/contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatAppDate } from '../../../utils/formatters';
import {
  announceConversationsChanged,
  conversationTitle,
  formatChatTime,
  lastMessageText,
  sameConversation,
  workoutRouteFor,
  type ConversationRef,
} from '../../../utils/conversations.ts';
import { defaultThread, threadInitial, threadWorkoutType } from '../../../utils/athlete-conversations.ts';
import { BottomSheet, GlassCard, GlassEmptyState, GlassErrorState, GlassLoadingState } from '../../glass';
import { typeColor } from '../../coach-board/mobile-board.ts';
import { cn } from '../../ui/utils';
import { ConversationHeader } from '../../workouts/ConversationHeader';
import { useWideScreen } from '../../workouts/useWideScreen';
import { WorkoutThreadSection } from '../../workouts/WorkoutThreadSection';
import { useAthleteConversations } from './useAthleteConversations';

export type ConversationRow = {
  key: string;
  kind: WorkoutThreadKind;
  id: string;
  title: string;
  date: string;
};

const PICKER_ROWS = 30;

export function conversationKey(kind: string, id: string) {
  return `${kind}:${id}`;
}

type Props = {
  athleteEmail: string;
  athleteName?: string;
  rows: ReadonlyArray<ConversationRow>;
  /** Kept for the page's own unread bookkeeping; the list reads its unread counters from the inbox. */
  unread?: ReadonlyArray<unknown>;
  /** Opened from a "new message" alert: this conversation is open at once. */
  autoOpenKey?: string;
  onOpenWorkout?: (row: ConversationRow) => void;
  onUnreadChange: () => void;
};

function ThreadAvatar({ item }: { item: CoachConversationDto }) {
  const color = typeColor(threadWorkoutType(item.workoutTitle));
  return (
    <span
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 text-[15px] font-bold text-g-text"
      style={{ borderColor: color, background: `color-mix(in srgb, ${color} 14%, transparent)` }}
      aria-hidden="true"
    >
      {threadInitial(item)}
    </span>
  );
}

function ThreadRow({ item, selected, onOpen }: { item: CoachConversationDto; selected: boolean; onOpen: () => void }) {
  const unread = item.unreadCount > 0;
  const day = item.workoutDate ? formatAppDate(item.workoutDate) : '';
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex min-h-[68px] w-full min-w-0 items-center gap-3 rounded-[14px] px-3 py-2.5 text-start text-inherit',
          selected ? 'bg-[rgba(255,255,255,0.10)]' : 'bg-transparent hover:bg-[rgba(255,255,255,0.05)]',
        )}
        data-testid="athlete-thread-row"
        data-unread={unread ? 'true' : 'false'}
      >
        <ThreadAvatar item={item} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-baseline gap-2">
            <span className={cn('t-body min-w-0 truncate text-g-text', unread ? 'font-bold' : 'font-semibold')} dir="ltr">{conversationTitle(item)}</span>
            {day ? <span className="t-caption shrink-0 text-g-muted" dir="ltr">{day}</span> : null}
            <time className={cn('t-caption ms-auto shrink-0', unread ? 'text-g-accent' : 'text-g-muted')} dateTime={item.lastActivityAt}>{formatChatTime(item.lastActivityAt)}</time>
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span className={cn('t-small min-w-0 flex-1 truncate', unread ? 'font-medium text-g-text' : 'text-g-muted')}>{lastMessageText(item)}</span>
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

function Chat({
  item,
  athleteEmail,
  athleteName,
  onBack,
  onRead,
  onSent,
}: {
  item: CoachConversationDto;
  athleteEmail: string;
  athleteName?: string;
  /** Phone only: the way back to the list. */
  onBack?: () => void;
  onRead: () => void;
  onSent: () => void;
}) {
  const location = useLocation();
  const route = workoutRouteFor(item, { to: `${location.pathname}${location.search}`, label: t('Conversations') });
  return (
    <>
      <ConversationHeader
        name={conversationTitle(item)}
        title={athleteName || item.athleteName}
        date={item.workoutDate}
        route={route}
        linkLabel={t('Workout details')}
        avatar={<ThreadAvatar item={item} />}
        onBack={onBack}
        backLabel={t('Back to {label}', { label: t('Conversations') })}
        className={onBack ? 'pt-safe' : 'pt-2'}
      />
      <WorkoutThreadSection
        key={conversationKey(item.kind, item.workoutId)}
        kind={item.kind}
        id={item.workoutId}
        athleteEmail={athleteEmail}
        athleteName={athleteName || item.athleteName}
        fullScreen
        onUnreadChange={(count) => { if (count === 0) onRead(); }}
        onSent={onSent}
      />
    </>
  );
}

/** The phone's full-screen chat: nothing scrolls behind it and the composer follows the iOS keyboard. */
function PhoneChat({ children, label, onClose }: { children: ReactNode; label: string; onClose: () => void }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const fit = () => {
      const el = sectionRef.current;
      if (!el) return;
      const keyboard = window.innerHeight - viewport.height > 120;
      el.dataset.keyboard = keyboard ? 'open' : 'closed';
      el.style.height = keyboard ? `${viewport.height}px` : '';
      el.style.transform = keyboard && viewport.offsetTop ? `translateY(${viewport.offsetTop}px)` : '';
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => { viewport.removeEventListener('resize', fit); viewport.removeEventListener('scroll', fit); };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector('[data-testid="message-menu"]')) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50">
      <section ref={sectionRef} role="dialog" aria-modal="true" aria-label={label} className="g-conversation flex h-[100dvh] min-w-0 flex-col bg-[var(--g-bg)]" data-testid="athlete-chat">
        {children}
      </section>
    </div>
  );
}

function asThread(row: ConversationRow, athleteEmail: string, athleteName: string): CoachConversationDto {
  return {
    threadKey: row.key, kind: row.kind, workoutId: row.id, athleteId: '', athleteEmail, athleteName,
    workoutTitle: row.title || null, workoutDate: row.date || null,
    lastMessage: { preview: '', authorRole: 'coach', authorName: '', createdAt: '' }, lastActivityAt: '', commentCount: 0, unreadCount: 0,
  };
}

/**
 * Conversations with this athlete as a WhatsApp-style list: only workouts that have messages, newest message first,
 * with the last message, its time and an unread counter. A phone opens a thread full screen (back returns to the list);
 * a desktop shows the list and the chat side by side. "+ שיחה על אימון" starts a thread on a recent workout.
 */
export function AthleteConversationsTab({ athleteEmail, athleteName = '', rows, autoOpenKey = '', onUnreadChange }: Props) {
  const wide = useWideScreen();
  const { threads, status, markRead, reload, retry } = useAthleteConversations(athleteEmail);
  const [chosen, setChosen] = useState<ConversationRef | null>(null);
  const [started, setStarted] = useState<CoachConversationDto | null>(null);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    const row = autoOpenKey ? rows.find((entry) => entry.key === autoOpenKey) : null;
    if (row) setChosen({ athleteEmail, kind: row.kind, id: row.id });
  }, [autoOpenKey, rows, athleteEmail]);

  const first = wide ? defaultThread(threads) : null;
  const selectedRef: ConversationRef | null = chosen ?? (first ? { athleteEmail, kind: first.kind, id: first.workoutId } : null);
  const selected = useMemo(() => {
    if (!selectedRef) return null;
    const found = threads.find((item) => sameConversation({ athleteEmail, kind: item.kind, id: item.workoutId }, selectedRef));
    if (found) return found;
    if (started && sameConversation({ athleteEmail, kind: started.kind, id: started.workoutId }, selectedRef)) return started;
    const row = rows.find((entry) => entry.kind === selectedRef.kind && entry.id === selectedRef.id);
    return row ? asThread(row, athleteEmail, athleteName) : null;
  }, [selectedRef, threads, started, rows, athleteEmail, athleteName]);

  const open = (item: CoachConversationDto) => setChosen({ athleteEmail, kind: item.kind, id: item.workoutId });
  const handleRead = () => {
    if (!selected) return;
    markRead({ athleteEmail, kind: selected.kind, id: selected.workoutId });
    announceConversationsChanged();
    onUnreadChange();
  };
  const handleSent = () => { void reload(); announceConversationsChanged(); };

  const pickable = useMemo(() => {
    const taken = new Set(threads.map((item) => conversationKey(item.kind, item.workoutId)));
    return rows.filter((row) => !taken.has(row.key)).slice(0, PICKER_ROWS);
  }, [rows, threads]);

  if (status === 'loading' && threads.length === 0) return <GlassLoadingState label={t('Loading the conversations…')} />;
  if (status === 'error' && threads.length === 0) return <GlassErrorState title={t('Could not load the conversations.')} onRetry={() => void retry()} />;

  const startButton = (
    <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => setPicking(true)} data-testid="athlete-new-thread">
      <Plus aria-hidden="true" className="h-4 w-4" />
      {t('Conversation about a workout')}
    </button>
  );

  const list = threads.length === 0 ? (
    <GlassEmptyState icon={<MessageCircle />} title={t('No conversations with the athlete yet')} description={t('A conversation starts from a workout. Choose one to write.')} />
  ) : (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0" aria-label={t('Conversations')}>
      {threads.map((item) => (
        <ThreadRow key={conversationKey(item.kind, item.workoutId)} item={item} selected={wide && sameConversation({ athleteEmail, kind: item.kind, id: item.workoutId }, selectedRef)} onOpen={() => open(item)} />
      ))}
    </ul>
  );

  const picker = (
    <BottomSheet open={picking} onOpenChange={setPicking} title={t('Choose a workout')} size="lg" data-testid="athlete-thread-picker">
      {pickable.length === 0 ? (
        <p className="t-small m-0 py-6 text-center text-g-muted">{t('No other workouts to talk about yet.')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {pickable.map((row) => (
            <li key={row.key}>
              <button
                type="button"
                className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-[14px] bg-transparent px-3 py-2 text-start text-inherit hover:bg-[rgba(255,255,255,0.05)]"
                onClick={() => { setStarted(asThread(row, athleteEmail, athleteName)); setChosen({ athleteEmail, kind: row.kind, id: row.id }); setPicking(false); }}
              >
                <span className="t-body min-w-0 flex-1 truncate font-medium text-g-text" dir="ltr">{row.title}</span>
                <span className="t-small shrink-0 text-g-muted" dir="ltr">{formatAppDate(row.date)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );

  const chat = selected ? (
    <Chat item={selected} athleteEmail={athleteEmail} athleteName={athleteName} onBack={wide ? undefined : () => setChosen(null)} onRead={handleRead} onSent={handleSent} />
  ) : null;

  if (wide) {
    return (
      <div className="grid h-[calc(100dvh-14rem)] min-h-[520px] min-w-0 grid-cols-[minmax(320px,360px)_1fr] gap-4" data-testid="athlete-conversations">
        <GlassCard padding="sm" className="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 className="t-body m-0 font-bold text-g-text">{t('Conversations')}</h2>
            {startButton}
          </div>
          {list}
        </GlassCard>
        {chat ? (
          <GlassCard padding="none" className="flex min-h-0 min-w-0 flex-col overflow-hidden" data-testid="athlete-chat-pane">{chat}</GlassCard>
        ) : (
          <GlassEmptyState icon={<MessageCircle />} title={t('Choose a conversation')} description={t('The conversation opens here, next to the list.')} />
        )}
        {picker}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="athlete-conversations">
      <GlassCard padding="sm" className="flex min-w-0 flex-col gap-2">{list}</GlassCard>
      <div className="flex justify-center">{startButton}</div>
      {picker}
      {chat && selected ? <PhoneChat label={conversationTitle(selected)} onClose={() => setChosen(null)}>{chat}</PhoneChat> : null}
    </div>
  );
}

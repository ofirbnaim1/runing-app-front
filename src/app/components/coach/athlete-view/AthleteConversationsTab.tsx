import { ChevronDown, ChevronUp, MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { WorkoutThreadKind, WorkoutThreadUnreadItemDto } from '../../../api/contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatAppDate } from '../../../utils/formatters';
import { CardFooter, CardHeaderAction, GlassCard, GlassEmptyState } from '../../glass';
import { WorkoutThreadSection } from '../../workouts/WorkoutThreadSection';

export type ConversationRow = {
  key: string;
  kind: WorkoutThreadKind;
  id: string;
  title: string;
  date: string;
};

const VISIBLE_STEP = 12;

export function conversationKey(kind: string, id: string) {
  return `${kind}:${id}`;
}

type Props = {
  athleteEmail: string;
  rows: ReadonlyArray<ConversationRow>;
  unread: ReadonlyArray<WorkoutThreadUnreadItemDto>;
  /** Opened from a "new message" alert: this conversation is open at once. */
  autoOpenKey?: string;
  onOpenWorkout: (row: ConversationRow) => void;
  onUnreadChange: () => void;
};

/**
 * Conversations of this athlete, one per workout. The list shows the athlete's workouts, newest first, with the
 * unread ones on top; a row opens its thread right there (the shared thread component). Kept deliberately simple so
 * the global conversation sheet can replace the inline thread later.
 */
export function AthleteConversationsTab({ athleteEmail, rows, unread, autoOpenKey = '', onOpenWorkout, onUnreadChange }: Props) {
  const [openKey, setOpenKey] = useState(autoOpenKey);
  const [visible, setVisible] = useState(VISIBLE_STEP);
  const unreadKeys = new Set(unread.map((item) => conversationKey(item.kind, item.id)));

  useEffect(() => {
    if (autoOpenKey) setOpenKey(autoOpenKey);
  }, [autoOpenKey]);

  // Unread first, then by date (the rows arrive newest first).
  const ordered = [...rows].sort((left, right) => Number(unreadKeys.has(right.key)) - Number(unreadKeys.has(left.key)));
  const shown = ordered.slice(0, Math.max(visible, ordered.findIndex((row) => row.key === openKey) + 1));

  if (rows.length === 0) {
    return <GlassEmptyState title={t('No workouts to talk about yet.')} />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="athlete-conversations">
      <p className="g-small g-muted m-0">{t('Each conversation belongs to a workout. Open a workout to read or write.')}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {shown.map((row) => {
          const open = openKey === row.key;
          const isUnread = unreadKeys.has(row.key);
          return (
            <li key={row.key}>
              <GlassCard padding="none" className="flex min-w-0 flex-col" data-unread={isUnread ? 'true' : undefined}>
                <button
                  type="button"
                  className="flex min-h-14 w-full min-w-0 items-center gap-3 bg-transparent px-4 py-2 text-start"
                  aria-expanded={open}
                  onClick={() => setOpenKey(open ? '' : row.key)}
                >
                  <span className="relative inline-flex shrink-0" aria-hidden="true">
                    <MessageCircle className="h-5 w-5 text-g-muted" />
                    {isUnread ? <span className="absolute -end-1 -top-1 h-2.5 w-2.5 rounded-full" style={{ background: 'var(--g-accent)' }} /> : null}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="t-body min-w-0 break-words font-medium text-g-text">{row.title}</span>
                    <span className="t-small g-muted" dir="ltr">{formatAppDate(row.date)}</span>
                  </span>
                  {isUnread ? <span className="g-badge g-badge-partial shrink-0">{t('New message')}</span> : null}
                  {open ? <ChevronUp className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />}
                </button>
                {open ? (
                  <div className="flex min-w-0 flex-col gap-3 border-t border-g-hair p-3">
                    <WorkoutThreadSection kind={row.kind} id={row.id} athleteEmail={athleteEmail} onUnreadChange={(count) => { if (count === 0) onUnreadChange(); }} />
                    <CardFooter><CardHeaderAction onClick={() => onOpenWorkout(row)}>{t('Workout details')}</CardHeaderAction></CardFooter>
                  </div>
                ) : null}
              </GlassCard>
            </li>
          );
        })}
      </ul>
      {shown.length < ordered.length ? (
        <button type="button" className="g-btn w-fit self-center" onClick={() => setVisible((count) => count + VISIBLE_STEP)}>{t('Show more')}</button>
      ) : null}
    </div>
  );
}

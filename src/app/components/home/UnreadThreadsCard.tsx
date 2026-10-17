// Athlete Home: workouts where the coach wrote and the athlete has not read it yet.
import { t } from '../../i18n/i18n.ts';
import { MessageCircle } from 'lucide-react';
import { GlassCard } from '../glass/GlassCard';

export type UnreadThreadRow = { key: string; title: string };

export function UnreadThreadsCard({ rows, onOpen, heading }: { rows: UnreadThreadRow[]; onOpen: (key: string) => void; /** Defaults to the athlete wording; the coach hub passes the coach wording. */ heading?: string }) {
  if (rows.length === 0) return null;
  return (
    <GlassCard as="section" padding="sm" aria-labelledby="unread-threads-heading" className="flex min-w-0 flex-col gap-1" data-testid="unread-threads">
      <h2 id="unread-threads-heading" className="g-label m-0 inline-flex items-center gap-2">
        <MessageCircle aria-hidden="true" className="h-4 w-4 text-g-accent" />
        {heading ?? t('New messages from your coach')}
      </h2>
      <ul className="g-list m-0 list-none p-0">
        {rows.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              onClick={() => onOpen(row.key)}
              className="flex min-h-[44px] w-full min-w-0 items-center gap-3 bg-transparent py-2 text-start text-inherit"
              aria-label={`${row.title}: ${t('Open the conversation')}`}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--g-accent)]" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm">{row.title}</span>
              <span className="g-link shrink-0 text-sm">{t('Open the conversation')}</span>
            </button>
          </li>
        ))}
      </ul>
    </GlassCard>
  );
}

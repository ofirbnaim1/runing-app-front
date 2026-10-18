import { ChevronLeft } from 'lucide-react';
import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';

export type CoachMessageItem = { key: string; title: string };

type CoachMessageRowProps = {
  /** Unread coach threads; the row is not rendered when empty. */
  items: CoachMessageItem[];
  onOpen: (key: string) => void;
  className?: string;
};

/**
 * One row, only when the coach wrote something the athlete has not read. It opens the newest workout
 * thread; further unread ones show as a count.
 */
export function CoachMessageRow({ items, onOpen, className }: CoachMessageRowProps) {
  if (items.length === 0) return null;
  const first = items[0];
  const more = items.length - 1;
  return (
    <GlassCard as="section" padding="sm" aria-label={t('Message from the coach')} className={className} data-testid="coach-message-row">
      <button
        type="button"
        onClick={() => onOpen(first.key)}
        className="flex min-h-[44px] w-full min-w-0 items-center gap-3 bg-transparent text-start text-inherit"
        aria-label={`${t('Message from the coach')}: ${first.title}`}
      >
        <span aria-hidden="true" className="g-num t-small inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-semibold" style={{ background: 'var(--g-grad)', color: '#fff' }}>
          {items.length}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="t-small font-semibold">{t('Message from the coach')}</span>
          <span className="t-small g-sub truncate">{more > 0 ? `${first.title} · +${more}` : first.title}</span>
        </span>
        <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted ltr:rotate-180" />
      </button>
    </GlassCard>
  );
}

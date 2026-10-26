import { MessageCircle } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '../ui/dropdown-menu';

export type CoachInboxItem = { key: string; title: string; count: number };

type CoachInboxButtonProps = {
  /** Workouts the coach wrote on and the athlete has not read yet, newest first. */
  items: CoachInboxItem[];
  onOpen: (key: string) => void;
};

/** The badge: unread coach messages, not workouts. */
export function coachInboxTotal(items: ReadonlyArray<CoachInboxItem>): number {
  return items.reduce((sum, item) => sum + Math.max(1, item.count), 0);
}

/**
 * The athlete Home's message icon at the top, with the number of unread coach messages. One workout opens
 * straight away; several open a short list; none says so.
 */
export function CoachInboxButton({ items, onOpen }: CoachInboxButtonProps) {
  const total = coachInboxTotal(items);
  const label = total > 0 ? t('Messages from the coach, {count} unread', { count: total }) : t('Messages from the coach');
  const icon = (
    <>
      <MessageCircle aria-hidden="true" />
      {total > 0 ? <span className="g-count-badge" aria-hidden="true" data-testid="coach-inbox-badge">{total > 99 ? '99+' : total}</span> : null}
    </>
  );

  if (items.length === 1) {
    return (
      <button type="button" className="g-topbar-icon-link border-0 bg-transparent" aria-label={label} title={t('Messages from the coach')} onClick={() => onOpen(items[0].key)} data-testid="coach-inbox-button">
        {icon}
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="g-topbar-icon-link border-0 bg-transparent" aria-label={label} title={t('Messages from the coach')} data-testid="coach-inbox-button">
          {icon}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" dir="rtl" sideOffset={6} className="z-[60] w-72 max-w-[calc(100vw-2rem)]" data-testid="coach-inbox-menu">
        <DropdownMenuLabel className="t-small font-semibold">{t('Messages from the coach')}</DropdownMenuLabel>
        {items.length === 0 ? (
          <p className="t-small g-sub m-0 px-2 pb-2">{t('No new messages.')}</p>
        ) : items.map((item) => (
          <DropdownMenuItem key={item.key} className="min-h-11 cursor-pointer gap-3" onSelect={() => onOpen(item.key)}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--g-accent)]" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{item.title}</span>
            <span className="g-num t-small shrink-0 text-g-muted">{item.count > 1 ? t('{count} messages', { count: item.count }) : t('One message')}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

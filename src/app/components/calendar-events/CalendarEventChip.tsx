import { Flag, Plane, StickyNote } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import type { CalendarEvent, CalendarEventType } from '../../api/range-events-contracts.ts';
import { daysBetween, describeCountdown, describeEvent, eventChipText } from './calendar-events.ts';

// One event as a chip: a flag for a race (with its A/B/C priority and a countdown), a plane for an
// unavailable span, a note for a note. The icon and the text carry the meaning, never colour alone.

const TYPE_STYLE: Record<CalendarEventType, string> = {
  race: 'border-partial/45 bg-partial/10 text-g-text',
  unavailable: 'border-g-hair-strong bg-white/[0.06] text-g-text-2',
  note: 'border-g-hair bg-white/[0.03] text-g-text-2',
};

export function CalendarEventIcon({ type, className }: { type: CalendarEventType; className?: string }) {
  const Icon = type === 'race' ? Flag : type === 'unavailable' ? Plane : StickyNote;
  return <Icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0', className)} />;
}

type CalendarEventChipProps = {
  event: CalendarEvent;
  today: string;
  /** Narrow cells: icon and priority only on small screens. */
  compact?: boolean;
  /** Opens the edit sheet; without it the chip only shows. */
  onClick?: (event: CalendarEvent) => void;
  /** Who it is for, shown before the title on the coach's club-wide views. */
  prefix?: string;
  className?: string;
};

export function CalendarEventChip({ event, today, compact = false, onClick, prefix, className }: CalendarEventChipProps) {
  const days = event.type === 'race' ? daysBetween(today, event.date) : Number.NaN;
  const countdown = event.type === 'race' && !Number.isNaN(days) && days >= 0 ? describeCountdown(days) : '';
  const pending = event.type === 'race' && event.status === 'suggested';
  const label = describeEvent(event, today);
  const body = (
    <>
      <CalendarEventIcon type={event.type} className={event.type === 'race' ? 'text-partial' : undefined} />
      {event.type === 'race' && event.racePriority ? (
        <span className="g-num inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-[4px] bg-partial/25 px-1 text-[10px] font-bold leading-none text-g-text" aria-hidden="true">
          {event.racePriority}
        </span>
      ) : null}
      <span className={cn('min-w-0 flex-1 truncate text-start', compact && 'hidden sm:inline')}>
        {prefix ? `${prefix}: ` : ''}{eventChipText(event)}
      </span>
      {countdown ? <span className="g-num hidden shrink-0 text-[10.5px] opacity-80 lg:inline">{countdown}</span> : null}
      {pending ? <span className="shrink-0 text-[10.5px] font-semibold text-partial" aria-hidden="true">{t('Pending')}</span> : null}
    </>
  );
  const baseClass = cn(
    'inline-flex min-h-7 w-full min-w-0 max-w-full items-center gap-1.5 rounded-g-sm border px-1.5 py-1 text-[11.5px] font-medium leading-tight',
    TYPE_STYLE[event.type],
    pending && 'border-dashed',
    className,
  );
  if (!onClick) {
    return <span className={baseClass} title={label} data-event-chip={event.type}>{body}</span>;
  }
  return (
    <button
      type="button"
      className={cn(baseClass, 'min-h-11 cursor-pointer lg:min-h-8 hover:border-g-hair-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent')}
      aria-label={t('{event}. Open', { event: label })}
      title={label}
      data-event-chip={event.type}
      onClick={(clickEvent) => {
        clickEvent.stopPropagation();
        onClick(event);
      }}
    >
      {body}
    </button>
  );
}

import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { summarizeWeekStrip, type WeekStripDay, type WeekStripStatus } from '../../utils/weekStrip';

// One 14 px mark per status: the shape carries the meaning, the colour backs it up.
function DayMark({ status, check = false }: { status: WeekStripStatus; check?: boolean }) {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 14 14" fill="none" aria-hidden="true" data-status={status}>
      {status === 'done' && !check ? <circle cx="7" cy="7" r="5.5" fill="var(--g-actual)" /> : null}
      {status === 'done' && check ? <path d="M2.5 7.5l3 3 6-7" stroke="var(--g-good)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /> : null}
      {status === 'missed' ? <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="var(--g-missed)" strokeWidth="2" strokeLinecap="round" /> : null}
      {status === 'planned' ? <circle cx="7" cy="7" r="5" stroke="var(--g-planned)" strokeWidth="1.5" /> : null}
      {status === 'unplanned_run' ? <circle cx="7" cy="7" r="2.25" fill="#6ea8ff" /> : null}
    </svg>
  );
}

type WeekStripProps = {
  days: ReadonlyArray<WeekStripDay>;
  /** Athlete name for the list's accessible name: "Dana's week". */
  name: string;
  className?: string;
  /** The computer roster: a done day is a green ✓ instead of a filled dot. */
  doneCheck?: boolean;
};

/**
 * Compact 7-day strip (Sunday first): filled = done, × = missed, hollow =
 * planned, small dot = unplanned run, empty = rest. Each day has its own label ("Tue: missed").
 */
export function WeekStrip({ days, name, className, doneCheck = false }: WeekStripProps) {
  if (days.length === 0) return null;
  const summary = summarizeWeekStrip(days);
  return (
    <ol
      className={cn('m-0 flex list-none items-end gap-1 p-0', className)}
      aria-label={summary ? t("{name}'s week: {summary}", { name, summary }) : t("{name}'s week", { name })}
      data-week-strip=""
    >
      {days.map((day) => (
        <li key={day.date} className="flex w-4 flex-col items-center gap-0.5" title={day.label}>
          <DayMark status={day.status} check={doneCheck} />
          <span
            className={cn('t-caption leading-none', day.isToday ? 'font-semibold text-g-accent' : 'text-g-muted')}
            aria-hidden="true"
          >
            {day.initial}
          </span>
          <span className="sr-only">{day.isToday ? t('{label} (today)', { label: day.label }) : day.label}</span>
        </li>
      ))}
    </ol>
  );
}

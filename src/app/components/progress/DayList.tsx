import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { StatusBadge, ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { resolveWeekDayLink, type WeekDayLink } from '../../utils/weeklyInsight';
import type { WeekDaySummary } from '../../utils/weeklySummary';
import { t } from '../../i18n/i18n.ts';

function formatKm(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function DayRow({ day, onOpen }: { day: WeekDaySummary; onOpen: (link: WeekDayLink) => void }) {
  const plan = day.planned[0] ?? null;
  // An unscheduled run is always "Unplanned" (app-wide wording rule).
  const title = day.planned.length > 0
    ? day.planned.map((entry) => entry.title).join(' + ')
    : day.runCount > 0
      ? t('Unplanned')
      : t('Rest');
  const kmLabel = day.actualKm > 0 ? formatKm(day.actualKm) : null;

  let badge: ReactNode = <ToneBadge tone="neutral" title={t('No workout')}>—</ToneBadge>;
  if (plan?.executionStatus) {
    const label = (plan.executionStatus === 'completed' || plan.executionStatus === 'partial') && kmLabel ? kmLabel : null;
    badge = <StatusBadge status={plan.executionStatus} label={label} />;
  } else if (day.runCount > 0) {
    badge = <span className="g-num t-small">{kmLabel ? `${kmLabel} ${t('km')}` : ''}</span>;
  } else if (plan) {
    badge = <ToneBadge tone="planned">{t('Planned')}</ToneBadge>;
  }

  const link = resolveWeekDayLink(day);
  const content = (
    <>
      <span className="t-small g-muted w-9 shrink-0">{t(day.weekday)}</span>
      <span className={cn('min-w-0 flex-1 truncate t-body', day.planned.length || day.runCount ? 'text-g-text' : 'text-g-muted')}>{title}</span>
      {badge}
      {link ? <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" /> : <span aria-hidden="true" className="w-4 shrink-0" />}
    </>
  );

  return (
    <li className="min-w-0 border-b border-g-hair-soft last:border-0">
      {link ? (
        <button
          type="button"
          onClick={() => onOpen(link)}
          className="flex min-h-[48px] w-full min-w-0 cursor-pointer items-center gap-3 border-0 bg-transparent py-2 text-start text-inherit"
          aria-label={`${t(day.weekday)}: ${title}. ${link.kind === 'run' ? t('Workout details') : t('Open the planned workout')}`}
        >
          {content}
        </button>
      ) : (
        <div className="flex min-h-[48px] min-w-0 items-center gap-3 py-2">{content}</div>
      )}
    </li>
  );
}

/** The week's seven days, one line each; a tap opens the day's run or planned workout. */
export function DayList({ days, onOpen }: { days: WeekDaySummary[]; onOpen: (link: WeekDayLink) => void }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" data-testid="progress-day-list">
      {days.map((day) => <DayRow key={day.dayKey} day={day} onOpen={onOpen} />)}
    </ul>
  );
}

import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router';
import type { StripDay, StripDayState, WeekProgress } from '../../utils/homeStrip';
import { GlassCard } from '../glass';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

type HomeWeekStripProps = {
  days: StripDay[];
  progress: WeekProgress;
  /** Where "Progress" goes. */
  progressTo?: string;
  className?: string;
};

// Fill = done, ring = still to come, amber = partial, red = missed, faint = rest. A shape and a word
// (aria-label) travel with the colour.
const DOT_CLASS: Record<StripDayState, string> = {
  done: 'bg-[var(--g-good)]',
  partial: 'bg-[var(--g-partial)]',
  missed: 'bg-[var(--g-bad)]',
  planned: 'bg-transparent ring-2 ring-inset ring-[var(--g-status-planned)]',
  rest: 'bg-[var(--g-hair)]',
};

/**
 * Home's week at a glance: seven days (done = filled dot, planned = outline), one progress line and one
 * sentence ("21 of 48 km · 4 km more than last week"). Time runs right to left in Hebrew.
 */
export function HomeWeekStrip({ days, progress, progressTo = '/progress', className }: HomeWeekStripProps) {
  return (
    <GlassCard as="section" aria-labelledby="home-week-heading" className={cn('flex min-w-0 flex-col gap-2', className)} data-testid="home-week-strip">
      <div className="-my-1 flex min-w-0 items-center justify-between gap-3">
        <h2 id="home-week-heading" className="g-label m-0">{t('This week')}</h2>
        <Link to={progressTo} className="g-link inline-flex min-h-[44px] items-center gap-0.5 t-small" data-testid="home-progress-link">
          {t('Progress')}
          <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0 ltr:rotate-180" />
        </Link>
      </div>

      <ol className="m-0 grid list-none grid-cols-7 gap-1 p-0" data-testid="home-week-days">
        {days.map((day) => (
          <li
            key={day.key}
            className={cn('flex min-w-0 flex-col items-center gap-1 rounded-[14px] px-0.5 py-2', day.isToday && 'bg-[rgba(255,255,255,0.08)] ring-1 ring-inset ring-[var(--g-hair)]')}
            aria-label={day.ariaLabel}
            aria-current={day.isToday ? 'date' : undefined}
            data-day-state={day.state}
          >
            <span className="t-caption g-muted">{day.weekday}</span>
            <span className={cn('g-num t-body font-semibold', day.isToday ? 'text-g-text' : 'text-g-text-2')}>{day.dayNumber}</span>
            <span aria-hidden="true" className={cn('block h-2.5 w-2.5 rounded-full', DOT_CLASS[day.state])} />
          </li>
        ))}
      </ol>

      <div className="flex min-w-0 flex-col gap-2">
        {progress.totalKm ? (
          <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--g-well)' }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-label={progress.volumeText} data-testid="home-week-progress">
            <div className="h-full rounded-full" style={{ width: `${progress.percent}%`, background: 'var(--g-grad)' }} />
          </div>
        ) : null}
        <p className="t-small m-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5" data-testid="home-week-line">
          <span className="g-num font-semibold text-g-text">{progress.volumeText}</span>
          {progress.compareText ? <><span className="g-muted" aria-hidden="true">·</span><span className="g-sub">{progress.compareText}</span></> : null}
        </p>
      </div>
    </GlassCard>
  );
}

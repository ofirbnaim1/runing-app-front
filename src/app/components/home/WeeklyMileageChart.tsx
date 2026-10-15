import { useId } from 'react';
import type { DashboardMileagePointDto } from '../../api/contracts';
import { formatDistanceValue } from '../../utils/formatters';
import { buildWeeklyMileageBars, describeWeeklyMileage, toLocalIsoDate } from '../../utils/homeWeek';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

type WeeklyMileageChartProps = {
  points: DashboardMileagePointDto[];
  today?: Date;
};

// Daily distance for the current week, Sunday first. Last week's same weekday sits behind each bar as
// a dashed outline, so shape (not only colour) tells the two weeks apart. The bars are decorative for
// screen readers; the figure caption carries the full text alternative.
export function WeeklyMileageChart({ points, today = new Date() }: WeeklyMileageChartProps) {
  const captionId = useId();
  const bars = buildWeeklyMileageBars(points, toLocalIsoDate(today));
  const hasLastWeek = bars.some((bar) => bar.lastWeekKm !== null);

  if (bars.length === 0) {
    return <p className="g-small g-muted m-0">{t('No daily distance yet.')}</p>;
  }

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2" aria-labelledby={captionId} data-testid="weekly-mileage-chart">
      <figcaption id={captionId} className="sr-only">{describeWeeklyMileage(bars)}</figcaption>
      {hasLastWeek ? (
        <div className="flex flex-wrap items-center justify-end gap-4 text-[11.5px] text-g-text-2" aria-hidden="true">
          <span className="me-auto text-g-muted">{t('Distance per day, km')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-actual" />{t('This week')}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] border border-dashed border-g-text-2 bg-white/[0.06]" />{t('Last week')}</span>
        </div>
      ) : null}
      {hasLastWeek ? null : <p className="g-small g-muted m-0" aria-hidden="true">{t('Distance per day, km')}</p>}
      <div aria-hidden="true" className="grid grid-cols-7 gap-1.5 sm:gap-3">
        {bars.map((bar) => (
          <div key={bar.date || bar.label} className="flex min-w-0 flex-col items-center gap-1">
            <span className="g-num h-4 text-[10px] text-g-text-2">{bar.distanceKm > 0 ? formatDistanceValue(bar.distanceKm) : ''}</span>
            <div className="relative flex h-20 w-full items-end justify-center rounded-md bg-white/[0.03]">
              {bar.lastWeekHeightPercent > 0 ? (
                <div
                  className="absolute bottom-0 left-1/2 w-full max-w-8 -translate-x-1/2 rounded-t-md border border-b-0 border-dashed border-g-text-2/60 bg-white/[0.06]"
                  style={{ height: `${bar.lastWeekHeightPercent}%` }}
                />
              ) : null}
              {bar.heightPercent > 0 ? (
                <div className="relative w-[70%] max-w-6 rounded-t-md bg-actual" style={{ height: `${bar.heightPercent}%` }} />
              ) : null}
            </div>
            <span className={cn('text-[11px]', bar.isToday ? 'font-semibold text-g-text' : bar.isFuture ? 'text-g-muted opacity-60' : 'text-g-muted')}>{t(bar.label)}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

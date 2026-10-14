import { useId } from 'react';
import type { DashboardMileagePointDto } from '../../api/contracts';
import { formatDistanceValue } from '../../utils/formatters';
import { buildWeeklyMileageBars, describeWeeklyMileage, toLocalIsoDate } from '../../utils/homeWeek';

type WeeklyMileageChartProps = {
  points: DashboardMileagePointDto[];
  today?: Date;
};

// Daily distance for the current week. The bars are decorative for screen readers; the figure
// caption carries the full text alternative.
export function WeeklyMileageChart({ points, today = new Date() }: WeeklyMileageChartProps) {
  const captionId = useId();
  const bars = buildWeeklyMileageBars(points, toLocalIsoDate(today));

  if (bars.length === 0) {
    return <p className="text-sm text-zinc-500">No daily distance yet.</p>;
  }

  return (
    <figure className="m-0" aria-labelledby={captionId} data-testid="weekly-mileage-chart">
      <figcaption id={captionId} className="sr-only">{describeWeeklyMileage(bars)}</figcaption>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1.5 sm:gap-3">
        {bars.map((bar) => (
          <div key={bar.date || bar.label} className="flex min-w-0 flex-col items-center gap-1">
            <span className="h-4 text-[10px] tabular-nums text-zinc-400">{bar.distanceKm > 0 ? formatDistanceValue(bar.distanceKm) : ''}</span>
            <div className="flex h-20 w-full items-end justify-center rounded-md bg-zinc-900/80">
              {bar.heightPercent > 0 ? (
                <div className="w-full max-w-8 rounded-md bg-icon-distance/75" style={{ height: `${bar.heightPercent}%` }} />
              ) : null}
            </div>
            <span className={`text-[11px] ${bar.isToday ? 'font-semibold text-zinc-100' : bar.isFuture ? 'text-zinc-600' : 'text-zinc-500'}`}>{bar.label}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { computeZoneShares, formatZoneDuration } from './glass-utils.ts';

export type HrZoneBarProps = {
  /** Minutes in Z1..Z5 (index 0 = Z1). Missing entries count as 0. */
  minutes: ReadonlyArray<number | null | undefined>;
  /** Show the five legend rows (dot · "Z2 Easy" · h:mm). Default true. */
  showLegend?: boolean;
  /** Bar height in px (default 10; the desktop Home card uses 14). */
  height?: number;
  /** Accessible name for the bar, default "Time in heart-rate zones". */
  ariaLabel?: string;
  className?: string;
};

/** Five-zone heart-rate bar (Recovery, Easy, Steady, Threshold, VO2max) with an optional legend. */
export function HrZoneBar({ minutes, showLegend = true, height = 10, ariaLabel, className }: HrZoneBarProps) {
  const { totalMinutes, zones } = computeZoneShares(minutes);
  const label = ariaLabel ?? t('Time in heart-rate zones');
  const summary = zones.map((zone) => `Z${zone.zone} ${t(zone.name)} ${formatZoneDuration(zone.minutes)} (${zone.percent}%)`).join(', ');

  return (
    <div className={cn('flex min-w-0 flex-col gap-3.5', className)} data-glass="hr-zones">
      <div className="g-zones" style={{ height }} role="img" aria-label={totalMinutes > 0 ? `${label}: ${summary}` : `${label}: ${t('no data')}`}>
        {zones.filter((zone) => zone.minutes > 0).map((zone) => (
          <span key={zone.zone} className={`g-z${zone.zone}`} style={{ flex: `${zone.minutes} 1 0` }} />
        ))}
      </div>
      {showLegend ? (
        <ul className="g-small m-0 flex list-none flex-col gap-2 p-0">
          {zones.map((zone) => (
            <li key={zone.zone} className="flex min-w-0 items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span className={`g-dot g-z${zone.zone}`} aria-hidden="true" />
                <span className="truncate">Z{zone.zone} {t(zone.name)}</span>
              </span>
              <span className="g-num shrink-0">{formatZoneDuration(zone.minutes)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

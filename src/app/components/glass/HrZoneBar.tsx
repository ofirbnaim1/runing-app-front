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
  /** Optional bpm range per zone (index 0 = Z1), shown muted next to the zone name. */
  ranges?: ReadonlyArray<string | null | undefined>;
  /** Add each zone's share of the total time (whole percents that sum to 100) after its duration. */
  showPercent?: boolean;
  className?: string;
};

/** Five-zone heart-rate bar (Recovery, Easy, Steady, Threshold, VO2max) with an optional legend. */
export function HrZoneBar({ minutes, showLegend = true, height = 10, ariaLabel, ranges, showPercent = false, className }: HrZoneBarProps) {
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
                {ranges?.[zone.zone - 1] ? <span className="g-muted shrink-0 whitespace-nowrap">{ranges[zone.zone - 1]}</span> : null}
              </span>
              {showPercent ? (
                <span className="flex shrink-0 items-center">
                  <span className="g-num min-w-[2.6rem] text-end">{formatZoneDuration(zone.minutes)}</span>
                  <span className="g-num g-muted min-w-[3rem] text-end" data-testid={`hr-zone-percent-${zone.zone}`}><bdi dir="ltr">{zone.percent}%</bdi></span>
                </span>
              ) : <span className="g-num shrink-0">{formatZoneDuration(zone.minutes)}</span>}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

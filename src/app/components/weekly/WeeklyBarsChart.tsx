import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { pickLabelIndexes, toBarPercent, toPlotPercent, zeroBasedTicks } from '../../utils/chartScale';

export type WeeklyBarPoint = {
  key: string;
  label: string;
  /** Planned value; null hides the planned bar (e.g. time without estimates). */
  planned: number | null;
  actual: number | null;
  isCurrent?: boolean;
};

type WeeklyBarsChartProps = {
  points: WeeklyBarPoint[];
  formatValue: (value: number) => string;
  /** Accessible name of the chart, e.g. "Planned and actual kilometres, last 8 weeks". */
  ariaLabel: string;
  showPlanned?: boolean;
  actualLabel?: string;
  plannedLabel?: string;
  height?: number;
};

/**
 * Grouped weekly bars. Planned is a dashed periwinkle outline, actual a solid orchid fill, so the two
 * series differ by more than hue (the Glass planned / actual pair is close for protan readers).
 * Each group is focusable and announces its values; hovering shows the same text as a tooltip.
 */
export function WeeklyBarsChart({
  points,
  formatValue,
  ariaLabel,
  showPlanned = true,
  actualLabel = t('Actual'),
  plannedLabel = t('Planned'),
  height = 220,
}: WeeklyBarsChartProps) {
  const axis = zeroBasedTicks(points.flatMap((point) => [showPlanned ? point.planned : null, point.actual]), 3);
  const gridValues = axis.ticks.filter((tick) => tick > 0);
  const toPercent = (value: number | null) => toBarPercent(value, axis);
  const labelled = new Set(pickLabelIndexes(points.length, 8));

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-3" aria-label={ariaLabel}>
      <div className="flex flex-wrap items-center justify-end gap-4 text-[12.5px] text-g-text-2" aria-hidden="true">
        {showPlanned ? (
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-[3px] border border-dashed border-planned bg-planned/25" />
            {plannedLabel}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-[3px] bg-actual" />
          {actualLabel}
        </span>
      </div>
      <div dir="ltr" className="relative min-w-0" style={{ height }}>
        {gridValues.map((value) => (
          <div
            key={value}
            className="pointer-events-none absolute inset-x-0 border-t border-g-hair-soft"
            style={{ bottom: `${toPlotPercent(value, axis)}%` }}
            aria-hidden="true"
          >
            <span className="absolute -top-2.5 start-0 bg-transparent g-num text-[10px] text-g-text-2">{formatValue(value)}</span>
          </div>
        ))}
        <ul className="relative m-0 flex h-full list-none items-end gap-1.5 border-b border-g-hair p-0 ps-8 sm:gap-3">
          {points.map((point) => {
            const description = [
              point.label,
              showPlanned && point.planned !== null ? `${plannedLabel.toLowerCase()} ${formatValue(point.planned)}` : '',
              `${actualLabel.toLowerCase()} ${point.actual !== null ? formatValue(point.actual) : t('none')}`,
              point.isCurrent ? t('week in progress') : '',
            ].filter(Boolean).join(', ');
            return (
              <li
                key={point.key}
                tabIndex={0}
                aria-label={description}
                title={description}
                className="group flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-t-[6px] outline-none focus-visible:bg-white/[0.05] hover:bg-white/[0.035]"
              >
                {showPlanned ? (
                  <span
                    aria-hidden="true"
                    className="w-full max-w-[22px] rounded-t-[4px] border border-b-0 border-dashed border-planned bg-planned/25"
                    style={{ height: `${toPercent(point.planned)}%` }}
                  />
                ) : null}
                <span
                  aria-hidden="true"
                  className={cn('w-full max-w-[22px] rounded-t-[4px] bg-actual', point.isCurrent && 'opacity-60')}
                  style={{ height: `${toPercent(point.actual)}%` }}
                />
              </li>
            );
          })}
        </ul>
      </div>
      <div dir="ltr" className="flex gap-1.5 ps-8 sm:gap-3" aria-hidden="true">
        {points.map((point, index) => (
          <span key={point.key} className={cn('min-w-0 flex-1 truncate text-center text-[10.5px]', point.isCurrent ? 'text-g-text' : 'text-g-text-2')}>
            {labelled.has(index) ? point.label : ''}
          </span>
        ))}
      </div>
    </figure>
  );
}

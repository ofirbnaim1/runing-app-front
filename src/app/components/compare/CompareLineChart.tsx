import { t } from '../../i18n/i18n.ts';
import { formatPaceTick, formatTickNumber, paceTicks, pickLabelIndexes, rangeTicks, toPlotPercent } from '../../utils/chartScale';
import type { LapSeriesPoint } from '../../utils/workoutComparisonSummary';

export type CompareSeries = {
  activityId: string;
  label: string;
  color: string;
  dashed: boolean;
};

type CompareLineChartProps = {
  points: LapSeriesPoint[];
  series: CompareSeries[];
  metric: 'pace' | 'hr';
  height?: number;
};

/**
 * Pace (or HR) per segment for every compared run. Lines are drawn in a stretched SVG with
 * non-scaling strokes; markers, labels and the per-segment hover / focus targets are HTML so text
 * stays readable at 360px. Faster pace is drawn higher.
 */
export function CompareLineChart({ points, series, metric, height = 220 }: CompareLineChartProps) {
  const read = (point: LapSeriesPoint, activityId: string) => {
    const entry = point.values[activityId];
    if (!entry) return null;
    return metric === 'pace' ? entry.paceSeconds : entry.hr;
  };
  const values = points.flatMap((point) => series.map((entry) => read(point, entry.activityId))).filter((value): value is number => value !== null);

  if (points.length < 2 || values.length < 2) {
    return <p className="g-small g-muted m-0">{metric === 'pace' ? t('Not enough pace data per step or lap to draw this chart.') : t('Not enough heart-rate data per step or lap to draw this chart.')}</p>;
  }

  const axis = metric === 'pace' ? paceTicks(values, 3) : rangeTicks(values, 3, 2);
  const format = (value: number) => (metric === 'pace' ? `${formatPaceTick(value)} ${t('min/km')}` : `${Math.round(value)} ${t('bpm')}`);
  // y in percent from the top; faster pace (lower seconds) and higher heart rate are both drawn higher.
  const toY = (value: number) => 100 - toPlotPercent(value, axis, metric === 'pace');
  // Steps run right to left: the first step (warm-up) at the right edge, the last at the left.
  const toX = (index: number) => (points.length === 1 ? 50 : 100 - (index / (points.length - 1)) * 100);
  const ticks = axis.ticks;
  const labelled = new Set(pickLabelIndexes(points.length, 5));

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2" aria-label={metric === 'pace' ? t('Pace per step or lap for {count} runs', { count: series.length }) : t('Average heart rate per step or lap for {count} runs', { count: series.length })}>
      <p className="g-small g-muted m-0" aria-hidden="true">{metric === 'pace' ? t('Pace, min/km (faster is higher)') : t('Average heart rate, bpm')}</p>
      <div className="flex min-w-0 gap-2 overflow-x-clip">
        <div className="relative w-12 shrink-0" style={{ height }} aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} dir="ltr" className="absolute end-0 -translate-y-1/2 g-num t-caption text-g-text-2" style={{ top: `${toY(tick)}%` }}>
              {metric === 'pace' ? formatPaceTick(tick) : formatTickNumber(tick)}
            </span>
          ))}
        </div>
        <div className="relative mx-2 min-w-0 flex-1" style={{ height }}>
          {ticks.map((tick) => (
            <span key={tick} aria-hidden="true" className="absolute inset-x-0 border-t border-g-hair-soft" style={{ top: `${toY(tick)}%` }} />
          ))}
          <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {series.map((entry) => {
              const coords = points
                .map((point, index) => {
                  const value = read(point, entry.activityId);
                  return value === null ? null : `${toX(index)},${toY(value)}`;
                })
                .filter(Boolean)
                .join(' ');
              return (
                <polyline
                  key={entry.activityId}
                  points={coords}
                  fill="none"
                  stroke={entry.color}
                  strokeWidth={2}
                  strokeDasharray={entry.dashed ? '6 4' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>
          {points.map((point, index) => {
            const description = [
              point.label,
              ...series.map((entry) => {
                const value = read(point, entry.activityId);
                return `${entry.label}: ${value === null ? t('no data') : format(value)}`;
              }),
            ].join(', ');
            const left = toX(index);
            const width = 100 / points.length;
            return (
              <div
                key={`${point.label}-${index}`}
                tabIndex={0}
                role="img"
                aria-label={description}
                title={description}
                className="group absolute inset-y-0 -translate-x-1/2 rounded-[6px] outline-none hover:bg-white/[0.04] focus-visible:bg-white/[0.06]"
                style={{ left: `${left}%`, width: `${Math.max(width, 4)}%` }}
              >
                {series.map((entry) => {
                  const value = read(point, entry.activityId);
                  if (value === null) return null;
                  return (
                    <span
                      key={entry.activityId}
                      aria-hidden="true"
                      className="absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[#17151D]"
                      style={{ top: `${toY(value)}%`, background: entry.color }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex ps-14 t-caption text-g-text-2" aria-hidden="true">
        {points.map((point, index) => (
          <span key={`${point.label}-${index}`} className="min-w-0 flex-1 truncate text-center">{labelled.has(index) ? point.label : ''}</span>
        ))}
      </div>
    </figure>
  );
}

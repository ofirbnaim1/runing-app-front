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

function formatPace(seconds: number) {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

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
    return <p className="g-small g-muted m-0">Not enough {metric === 'pace' ? 'pace' : 'heart-rate'} data per segment to draw this chart.</p>;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = Math.max((max - min) * 0.15, metric === 'pace' ? 5 : 2);
  const low = min - padding;
  const high = max + padding;
  const format = (value: number) => (metric === 'pace' ? `${formatPace(value)} /km` : `${Math.round(value)} bpm`);
  // y in percent from the top; pace is inverted so faster (lower) is higher.
  const toY = (value: number) => (metric === 'pace' ? ((value - low) / (high - low)) * 100 : (1 - (value - low) / (high - low)) * 100);
  const toX = (index: number) => (points.length === 1 ? 50 : (index / (points.length - 1)) * 100);
  const ticks = [min, (min + max) / 2, max];

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2" aria-label={`${metric === 'pace' ? 'Pace' : 'Average heart rate'} per segment for ${series.length} runs`}>
      <div className="flex min-w-0 gap-2 overflow-x-clip">
        <div className="relative w-12 shrink-0" style={{ height }} aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2 text-[10px] text-g-muted" style={{ top: `${toY(tick)}%` }}>
              {metric === 'pace' ? formatPace(tick) : Math.round(tick)}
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
                return `${entry.label}: ${value === null ? 'no data' : format(value)}`;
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
      <div className="flex justify-between pl-14 text-[10px] text-g-muted" aria-hidden="true">
        <span className="truncate">{points[0].label}</span>
        {points.length > 2 ? <span className="truncate">{points[Math.floor((points.length - 1) / 2)].label}</span> : null}
        <span className="truncate">{points[points.length - 1].label}</span>
      </div>
    </figure>
  );
}

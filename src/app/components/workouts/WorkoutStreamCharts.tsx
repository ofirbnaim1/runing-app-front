import { t, tk } from '../../i18n/i18n.ts';
import { useState } from 'react';
import type { WorkoutStreamPointDto } from '../../api/contracts';
import { availableMetrics, buildChartSeries, chartPath, chartXTicks, chartYTicks, type StreamMetric } from '../../utils/workoutStreams';
import { SegmentedControl } from '../glass';

const LABELS: Record<StreamMetric, string> = { pace: tk('Pace'), hr: tk('Heart rate'), elevation: tk('Elevation') };
const UNIT_TEXT: Record<StreamMetric, string> = { pace: tk('Pace (min/km)'), hr: tk('Heart rate (bpm)'), elevation: tk('Elevation (m)') };
const COLORS: Record<StreamMetric, string> = { pace: 'var(--g-accent)', hr: 'var(--g-missed)', elevation: 'var(--g-z4)' };

const W = 640;
const H = 220;
const LEFT = 48;
const RIGHT = 12;
const TOP = 12;
const BOTTOM = 34;

/** Pace, heart rate and elevation over distance (km). One metric at a time. */
export function WorkoutStreamCharts({ points }: { points: WorkoutStreamPointDto[] }) {
  const metrics = availableMetrics(points);
  const [selected, setSelected] = useState<StreamMetric>(metrics[0] ?? 'pace');
  const metric = metrics.includes(selected) ? selected : metrics[0];
  if (!metric) return <p className="g-small g-muted m-0">{t('No pace, heart-rate or elevation samples for this run.')}</p>;
  const series = buildChartSeries(points, metric);
  if (!series) return null;

  const plotW = W - LEFT - RIGHT;
  const plotH = H - TOP - BOTTOM;
  const yTicks = chartYTicks(series);
  const xTicks = chartXTicks(series.maxX);
  const path = chartPath(series, plotW, plotH);
  const first = series.points[0];
  const last = series.points[series.points.length - 1];

  return (
    <div dir="ltr" className="flex min-w-0 flex-col gap-3" data-testid="workout-stream-chart">
      {metrics.length > 1 ? (
        <SegmentedControl
          ariaLabel={t('Chart metric')}
          value={metric}
          onChange={setSelected}
          options={metrics.map((value) => ({ value, label: t(LABELS[value]) }))}
        />
      ) : null}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label={t('{metric} over distance in km, from {from} to {to} {unit}, over {distance} km', { metric: t(UNIT_TEXT[metric]), from: yTicks[2], to: yTicks[0], unit: t(series.unit), distance: series.maxX.toFixed(1) })}
      >
        {[0, 0.5, 1].map((ratio, index) => (
          <g key={ratio}>
            <line x1={LEFT} x2={W - RIGHT} y1={TOP + ratio * plotH} y2={TOP + ratio * plotH} stroke="var(--g-hair)" strokeWidth="1" />
            <text x={LEFT - 6} y={TOP + ratio * plotH + 4} textAnchor="end" fontSize="11" fill="var(--g-text-3, #9aa0b4)">{yTicks[index]}</text>
          </g>
        ))}
        {xTicks.map((km) => {
          const x = LEFT + (km / series.maxX) * plotW;
          return <text key={km} x={x} y={H - 16} textAnchor={km === 0 ? 'start' : 'middle'} fontSize="11" fill="var(--g-text-3, #9aa0b4)">{km}</text>;
        })}
        <text x={LEFT + plotW / 2} y={H - 2} textAnchor="middle" fontSize="11" fill="var(--g-text-3, #9aa0b4)">{t('Distance (km)')}</text>
        <text x={4} y={TOP + 2} fontSize="11" fill="var(--g-text-3, #9aa0b4)">{t(series.unit)}</text>
        <g transform={`translate(${LEFT} ${TOP})`}>
          <path d={path} fill="none" stroke={COLORS[metric]} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        </g>
      </svg>
      <p className="g-small g-muted m-0">
        {metric === 'pace'
          ? t('{metric} · {from} to {to} km · faster is higher', { metric: t(UNIT_TEXT[metric]), from: first.x.toFixed(1), to: last.x.toFixed(1) })
          : t('{metric} · {from} to {to} km', { metric: t(UNIT_TEXT[metric]), from: first.x.toFixed(1), to: last.x.toFixed(1) })}
      </p>
    </div>
  );
}

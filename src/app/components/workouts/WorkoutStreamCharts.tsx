import { t, tk, ltr } from '../../i18n/i18n.ts';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { WorkoutStreamPointDto } from '../../api/contracts';
import {
  availableOverlayMetrics,
  buildOverlaySeries,
  formatOverlayValue,
  OVERLAY_STORAGE_KEY,
  overlayAreaPath,
  overlayPath,
  overlayUnit,
  pointerToX,
  resolveSelection,
  sampleAtX,
  scaleY,
  sharedMaxX,
  timeXTicks,
  type OverlayMetric,
  type OverlaySeries,
  type OverlayXMode,
} from '../../utils/streamOverlay';
import { chartXTicks } from '../../utils/workoutStreams';
import { SegmentedControl } from '../glass';

const LABELS: Record<OverlayMetric, string> = { pace: tk('Pace'), hr: tk('Heart rate'), elevation: tk('Elevation'), cadence: tk('Cadence') };
const COLORS: Record<OverlayMetric, string> = { pace: 'var(--g-accent)', hr: 'var(--g-missed)', elevation: 'var(--g-z4)', cadence: 'var(--g-z1)' };

/** Drawing width before the container is measured (server render, tests). */
const DEFAULT_W = 640;

/** The chart is drawn in real CSS pixels at a fixed height, so labels stay 11px on every screen. */
export function chartHeightFor(width: number): number {
  return width < 480 ? 210 : 260;
}
const LEFT = 46;
const TOP = 12;
const BOTTOM = 34;

function readStoredSelection(): string | null {
  try {
    return window.localStorage.getItem(OVERLAY_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeSelection(selection: OverlayMetric[]) {
  try {
    window.localStorage.setItem(OVERLAY_STORAGE_KEY, JSON.stringify(selection));
  } catch {
    /* storage unavailable: the selection just is not remembered */
  }
}

/** Top, middle, bottom tick labels as the reader sees them (pace is inverted: fastest on top). */
function axisTicks(series: OverlaySeries): string[] {
  const mid = (series.minY + series.maxY) / 2;
  const f = (value: number) => formatOverlayValue(series.metric, value);
  return series.metric === 'pace' ? [f(series.minY), f(mid), f(series.maxY)] : [f(series.maxY), f(mid), f(series.minY)];
}

function rangeText(series: OverlaySeries): string {
  const a = formatOverlayValue(series.metric, series.metric === 'pace' ? series.maxY : series.minY);
  const b = formatOverlayValue(series.metric, series.metric === 'pace' ? series.minY : series.maxY);
  return `${a}-${b}`;
}

/**
 * Pace, heart rate, elevation and cadence over distance (or time) on one chart.
 * Each metric has its own scale; scrubbing reports the stream point index to the parent (map marker).
 */
export function WorkoutStreamCharts({ points, onScrub }: { points: WorkoutStreamPointDto[]; onScrub?: (pointIndex: number | null) => void }) {
  const available = useMemo(() => availableOverlayMetrics(points), [points]);
  const [stored, setStored] = useState<OverlayMetric[]>(() => resolveSelection(readStoredSelection(), available));
  const [mode, setMode] = useState<OverlayXMode>('distance');
  const [scrubX, setScrubX] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [W, setW] = useState(DEFAULT_W);
  const H = chartHeightFor(W);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const width = Math.round(box.getBoundingClientRect().width);
      if (width > 0) setW(width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [available.length]);

  const selection = useMemo(() => {
    const kept = stored.filter((metric) => available.includes(metric));
    return kept.length > 0 ? kept : resolveSelection(null, available);
  }, [stored, available]);

  const series = useMemo(
    () => selection.map((metric) => buildOverlaySeries(points, metric, mode)).filter((entry): entry is OverlaySeries => entry !== null),
    [points, selection, mode],
  );
  const hasTime = useMemo(() => points.some((point) => point.t > 0), [points]);

  const toggle = useCallback(
    (metric: OverlayMetric) => {
      const current = selection.includes(metric);
      if (current && selection.length === 1) return; // always keep one metric visible
      const next = available.filter((entry) => (entry === metric ? !current : selection.includes(entry)));
      setStored(next);
      storeSelection(next);
    },
    [available, selection],
  );

  const emit = useCallback(
    (x: number | null) => {
      setScrubX(x);
      if (!onScrub) return;
      if (x === null || series.length === 0) onScrub(null);
      else onScrub(sampleAtX(series[0], x).index);
    },
    [onScrub, series],
  );

  if (available.length === 0) return <p className="g-small g-muted m-0">{t('No pace, heart-rate or elevation samples for this run.')}</p>;
  if (series.length === 0) return null;

  const maxX = sharedMaxX(series);
  const rightAxis = series.length > 1;
  const right = rightAxis ? 46 : 12;
  const plotW = W - LEFT - right;
  const plotH = H - TOP - BOTTOM;
  const xTicks = mode === 'time' ? timeXTicks(maxX) : chartXTicks(maxX);
  const axisSeries = [series[0], rightAxis ? series[1] : null];
  const xLabel = mode === 'time' ? t('Time (min)') : t('Distance (km)');
  const xUnit = mode === 'time' ? t('min') : t('km');

  const handlePointer = (event: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const px = ((event.clientX - rect.left) / rect.width) * W;
    emit(pointerToX(px, LEFT, plotW, maxX));
  };
  const handleKey = (event: KeyboardEvent<SVGSVGElement>) => {
    const step = maxX / 100;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const base = scrubX ?? 0;
      emit(Math.min(maxX, Math.max(0, base + (event.key === 'ArrowRight' ? step : -step))));
    } else if (event.key === 'Escape') {
      emit(null);
    }
  };

  const crosshairX = scrubX === null ? null : LEFT + (scrubX / maxX) * plotW;
  const readouts = scrubX === null ? [] : series.map((entry) => ({ entry, sample: sampleAtX(entry, scrubX) }));
  const tooltipLeftPct = crosshairX === null ? 0 : Math.min(78, Math.max(22, (crosshairX / W) * 100));
  const summary = series.map((entry) => `${t(LABELS[entry.metric])} ${rangeText(entry)} ${t(overlayUnit(entry.metric))}`).join(', ');

  return (
    <div dir="ltr" className="flex min-w-0 flex-col gap-3" data-testid="workout-stream-chart">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Chart metrics')}>
        {available.map((metric) => {
          const on = selection.includes(metric);
          const entry = series.find((candidate) => candidate.metric === metric);
          return (
            <button
              key={metric}
              type="button"
              className="g-chip g-chip-sm"
              aria-pressed={on}
              onClick={() => toggle(metric)}
              data-testid={`stream-chip-${metric}`}
              style={{ minHeight: 44 }}
            >
              <span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 999, background: COLORS[metric], opacity: on ? 1 : 0.35 }} />
              <span>{t(LABELS[metric])}</span>
              {on && entry ? <span className="g-small g-muted">{ltr(rangeText(entry))}</span> : null}
            </button>
          );
        })}
      </div>
      {hasTime ? (
        <SegmentedControl
          ariaLabel={t('Chart x axis')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'distance', label: t('Distance') },
            { value: 'time', label: t('Time') },
          ]}
        />
      ) : null}
      <div ref={boxRef} className="relative min-w-0">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          className="block w-full"
          style={{ touchAction: 'pan-y', userSelect: 'none' }}
          role="img"
          tabIndex={0}
          aria-label={t('Stream chart over {axis}: {summary}', { axis: xLabel, summary })}
          onPointerDown={handlePointer}
          onPointerMove={handlePointer}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') emit(null);
          }}
          onKeyDown={handleKey}
          onBlur={() => emit(null)}
          data-testid="stream-chart-svg"
        >
          {[0, 0.5, 1].map((ratio) => (
            <line key={ratio} x1={LEFT} x2={W - right} y1={TOP + ratio * plotH} y2={TOP + ratio * plotH} stroke="var(--g-hair)" strokeWidth="1" />
          ))}
          {axisSeries.map((entry, axisIndex) => {
            if (!entry) return null;
            const ticks = axisTicks(entry);
            const x = axisIndex === 0 ? LEFT - 6 : W - right + 6;
            return (
              <g key={entry.metric}>
                {[0, 0.5, 1].map((ratio, i) => (
                  <text key={ratio} x={x} y={TOP + ratio * plotH + 4} textAnchor={axisIndex === 0 ? 'end' : 'start'} fontSize="11" fill={COLORS[entry.metric]}>{ticks[i]}</text>
                ))}
              </g>
            );
          })}
          {xTicks.map((value) => (
            <text key={value} x={LEFT + (value / maxX) * plotW} y={H - 16} textAnchor={value === 0 ? 'start' : 'middle'} fontSize="11" fill="var(--g-text-3, #9aa0b4)">{value}</text>
          ))}
          <text x={LEFT + plotW / 2} y={H - 2} textAnchor="middle" fontSize="11" fill="var(--g-text-3, #9aa0b4)">{xLabel}</text>
          <g transform={`translate(${LEFT} ${TOP})`}>
            {series.filter((entry) => entry.metric === 'elevation').map((entry) => (
              <path key="area" d={overlayAreaPath(entry, maxX, plotW, plotH)} fill={COLORS.elevation} fillOpacity="0.16" stroke="none" data-testid="stream-elevation-area" />
            ))}
            {series.map((entry) => (
              <path
                key={entry.metric}
                d={overlayPath(entry, maxX, plotW, plotH)}
                fill="none"
                stroke={COLORS[entry.metric]}
                strokeWidth={entry.metric === 'elevation' ? 1.5 : 2.25}
                strokeOpacity={entry.metric === 'elevation' ? 0.85 : 1}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {readouts.map(({ entry, sample }) => (
              <circle key={entry.metric} cx={(sample.x / maxX) * plotW} cy={scaleY(entry, sample.y, plotH)} r="4" fill={COLORS[entry.metric]} stroke="var(--g-surface-popover, #1c1a24)" strokeWidth="1.5" />
            ))}
          </g>
          {crosshairX !== null ? <line x1={crosshairX} x2={crosshairX} y1={TOP} y2={TOP + plotH} stroke="var(--g-text-3, #9aa0b4)" strokeWidth="1" strokeDasharray="3 3" /> : null}
        </svg>
        {scrubX !== null ? (
          <div
            className="pointer-events-none absolute top-1 rounded-xl border border-[var(--g-hair)] px-3 py-2 text-xs"
            style={{ left: `${tooltipLeftPct}%`, transform: 'translateX(-50%)', background: 'var(--g-surface-popover, #1c1a24)' }}
            role="status"
            data-testid="stream-chart-tooltip"
          >
            <div className="g-muted tabular-nums">{ltr(`${scrubX.toFixed(mode === 'time' ? 1 : 2)} ${xUnit}`)}</div>
            {readouts.map(({ entry, sample }) => (
              <div key={entry.metric} className="flex items-center gap-2 whitespace-nowrap tabular-nums">
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, background: COLORS[entry.metric], display: 'inline-block' }} />
                <span>{t(LABELS[entry.metric])}</span>
                <strong>{ltr(`${formatOverlayValue(entry.metric, sample.y)} ${t(overlayUnit(entry.metric))}`)}</strong>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <p className="g-small g-muted m-0">
        {series.some((entry) => entry.metric === 'pace') ? `${t('Pace axis is inverted: faster is higher.')} ` : ''}
        {t('Touch or hover the chart to see values and the point on the map.')}
      </p>
    </div>
  );
}

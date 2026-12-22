import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ltr, t, tk } from '../../i18n/i18n.ts';
import {
  availableStreamMetrics,
  describeTimeGap,
  GRID_STEP_KM,
  gridLength,
  metricRange,
  niceTicks,
  snapRange,
  type CompareStreamMetric,
  type GridRun,
} from '../../utils/compareStreams.ts';
import { formatOverlayValue, overlayUnit } from '../../utils/streamOverlay';
import { cn } from '../ui/utils';
import type { CompareMapDot } from './CompareRouteMap';

const CompareRouteMap = lazy(() => import('./CompareRouteMap'));

// Run comparison, wave 2: every run's stream drawn over the others on one distance axis (0 at the right, like the
// page), a scrubber that reads all runs at one distance, and the runs as dots on the reference route.

export type StreamRun = { activityId: string; date: string; color: string; dashed: boolean; grid: GridRun };

const METRIC_LABELS: Record<CompareStreamMetric, string> = {
  pace: tk('Pace'),
  hr: tk('Heart rate'),
  elevation: tk('Elevation'),
  cadence: tk('Cadence'),
};

/** The chart is drawn at its real width (measured), so its text stays 12px on a phone too. */
const DEFAULT_W = 640;
const H = 232;
const PAD_TOP = 14;
const PAD_BOTTOM = 26;
const PAD_LEFT = 12;
/** Room for the value labels at the right edge. */
const PAD_RIGHT = 52;
const PLOT_H = H - PAD_TOP - PAD_BOTTOM;
/** Arrow keys move the scrubber by 100 m. */
const KEY_STEP_CELLS = 5;

function kmTicks(maxKm: number) {
  const step = maxKm > 16 ? 4 : maxKm > 8 ? 2 : maxKm > 3 ? 1 : 0.5;
  const ticks: number[] = [];
  for (let km = 0; km <= maxKm + 1e-9; km += step) ticks.push(Number(km.toFixed(1)));
  return ticks;
}

function linePath(values: ReadonlyArray<number | null>, x: (cell: number) => number, y: (value: number) => number) {
  let path = '';
  let open = false;
  values.forEach((value, cell) => {
    if (value === null) {
      open = false;
      return;
    }
    path += `${open ? 'L' : 'M'}${x(cell).toFixed(1)} ${y(value).toFixed(1)}`;
    open = true;
  });
  return path;
}

export function CompareStreamChart({
  runs,
  referenceId,
  align,
  canAlign,
  onAlignChange,
}: {
  runs: StreamRun[];
  referenceId: string | null;
  align: boolean;
  canAlign: boolean;
  onAlignChange: (align: boolean) => void;
}) {
  const grids = useMemo(() => runs.map((run) => run.grid), [runs]);
  const metrics = useMemo(() => availableStreamMetrics(grids), [grids]);
  const [chosen, setChosen] = useState<CompareStreamMetric>('pace');
  const metric = metrics.includes(chosen) ? chosen : metrics[0] ?? 'pace';
  const [cell, setCell] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const dragging = useRef(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [W, setW] = useState(DEFAULT_W);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width > 0) setW(width);
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const PLOT_W = W - PAD_LEFT - PAD_RIGHT;

  const cells = gridLength(grids);
  const maxKm = Math.max(GRID_STEP_KM, (cells - 1) * GRID_STEP_KM);
  const range = useMemo(() => {
    const raw = metricRange(grids, metric);
    return raw ? snapRange(raw, metric) : null;
  }, [grids, metric]);
  const reference = runs.find((run) => run.activityId === referenceId) ?? runs[0];

  // A new set of runs or an alignment change moves the grid: keep the scrubber inside it.
  useEffect(() => {
    setCell((current) => (current === null ? null : Math.min(current, Math.max(0, cells - 1))));
  }, [cells]);

  const x = (index: number) => W - PAD_RIGHT - ((index * GRID_STEP_KM) / maxKm) * PLOT_W;
  const y = (value: number) => {
    if (!range) return PAD_TOP + PLOT_H / 2;
    const ratio = (value - range.lo) / (range.hi - range.lo || 1);
    // Faster pace sits higher.
    return metric === 'pace' ? PAD_TOP + ratio * PLOT_H : PAD_TOP + (1 - ratio) * PLOT_H;
  };

  const cellFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    const px = ((event.clientX - box.left) / box.width) * W;
    const km = ((W - PAD_RIGHT - px) / PLOT_W) * maxKm;
    return Math.max(0, Math.min(cells - 1, Math.round(km / GRID_STEP_KM)));
  };
  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    dragging.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setLocked(true);
    setCell(cellFromPointer(event));
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (dragging.current || (!locked && event.pointerType === 'mouse')) setCell(cellFromPointer(event));
  };
  const endDrag = (event: PointerEvent<SVGSVGElement>) => {
    dragging.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };
  const onPointerLeave = () => {
    if (!locked && !dragging.current) setCell(null);
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    // RTL axis: the left arrow moves further along the run.
    const step = event.key === 'ArrowLeft' ? KEY_STEP_CELLS : event.key === 'ArrowRight' ? -KEY_STEP_CELLS : 0;
    if (step) {
      event.preventDefault();
      setLocked(true);
      setCell((current) => Math.max(0, Math.min(cells - 1, (current ?? 0) + step)));
    } else if (event.key === 'Escape') {
      setLocked(false);
      setCell(null);
    }
  };

  const yTicks = range ? niceTicks(range, metric) : [];
  const readCell = cell ?? null;

  const route = useMemo(() => {
    const grid = reference?.grid;
    if (!grid) return [];
    const points: Array<{ lat: number; lon: number }> = [];
    grid.lat.forEach((lat, index) => {
      const lon = grid.lon[index];
      if (lat !== null && lon !== null && index % 3 === 0) points.push({ lat, lon });
    });
    return points;
  }, [reference]);
  const dots = useMemo<CompareMapDot[]>(() => {
    const at = readCell ?? 0;
    return runs.flatMap((run) => {
      const index = Math.min(at, run.grid.lat.length - 1);
      const lat = run.grid.lat[index];
      const lon = run.grid.lon[index];
      return lat !== null && lon !== null ? [{ activityId: run.activityId, color: run.color, label: run.date, lat, lon }] : [];
    });
  }, [runs, readCell]);

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="compare-stream-chart">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="g-label m-0" id="compare-chart-title">{t('Run over run')}</h2>
        {canAlign ? (
          <button type="button" className="g-chip g-chip-sm" aria-pressed={align} onClick={() => onAlignChange(!align)}>
            {t('Align to the main set')}
          </button>
        ) : null}
      </div>
      <div className="g-chips" role="radiogroup" aria-label={t('Chart metric')}>
        {metrics.map((value) => (
          <button key={value} type="button" role="radio" aria-checked={metric === value} className="g-chip g-chip-sm" onClick={() => setChosen(value)}>
            {t(METRIC_LABELS[value])}
          </button>
        ))}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)] rounded-xl"
        style={{ touchAction: 'pan-y' }}
        role="img"
        tabIndex={0}
        aria-label={t('Hover or drag on the chart to read every run at one distance.')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={onPointerLeave}
        onKeyDown={onKeyDown}
      >
        {yTicks.map((value) => (
          <g key={value}>
            <line x1={PAD_LEFT} x2={W - PAD_RIGHT} y1={y(value)} y2={y(value)} stroke="var(--g-hair-strong)" strokeDasharray="2 5" />
            <text x={W - PAD_RIGHT + 8} y={y(value) + 4} fill="var(--g-muted)" fontSize={12} textAnchor="start" direction="ltr">
              {formatOverlayValue(metric, value)}
            </text>
          </g>
        ))}
        {kmTicks(maxKm).map((km) => (
          <text key={km} x={W - PAD_RIGHT - (km / maxKm) * PLOT_W} y={H - 6} fill="var(--g-muted)" fontSize={12} textAnchor="middle" direction="ltr">
            {km}
          </text>
        ))}
        {/* The reference is drawn last and a touch thicker, so it reads as the line the others are measured against. */}
        {[...runs].sort((a, b) => Number(a.activityId === reference?.activityId) - Number(b.activityId === reference?.activityId)).map((run) => (
          <path
            key={run.activityId}
            d={linePath(run.grid.values[metric], x, y)}
            fill="none"
            stroke={run.color}
            strokeWidth={run.activityId === reference?.activityId ? 2.6 : 1.9}
            strokeOpacity={0.92}
            strokeDasharray={run.dashed ? '6 4' : undefined}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {readCell !== null ? (
          <g pointerEvents="none">
            <line x1={x(readCell)} x2={x(readCell)} y1={PAD_TOP - 4} y2={H - PAD_BOTTOM} stroke="var(--g-text-2)" strokeWidth={1.2} />
            {runs.map((run) => {
              const value = run.grid.values[metric][readCell];
              return value == null ? null : <circle key={run.activityId} cx={x(readCell)} cy={y(value)} r={4.5} fill={run.color} stroke="var(--g-bg)" strokeWidth={2} />;
            })}
          </g>
        ) : null}
      </svg>

      <div className="flex min-w-0 flex-col gap-2" aria-live="polite" data-testid="compare-stream-readout">
        {readCell === null ? (
          <p className="g-small g-sub m-0">{t('Hover or drag on the chart to read every run at one distance.')}</p>
        ) : (
          <>
            <p className="g-small g-sub m-0">{t('at {km} km', { km: ltr((readCell * GRID_STEP_KM).toFixed(2)) })}</p>
            <ul className="m-0 grid list-none grid-cols-1 gap-1.5 p-0 sm:grid-cols-2" role="list">
              {runs.map((run) => {
                const value = run.grid.values[metric][readCell];
                const isReference = run.activityId === reference?.activityId;
                const gap = !isReference && reference ? describeTimeGap(run.grid, reference.grid, readCell) : null;
                return (
                  <li key={run.activityId} className="flex min-w-0 items-center gap-2 rounded-xl border border-[var(--g-hair)] px-3 py-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: run.color }} aria-hidden="true" />
                    <span className="t-small font-semibold text-g-text">{run.date}</span>
                    <span className="t-small text-g-text tabular-nums">
                      {value == null ? '—' : `${ltr(formatOverlayValue(metric, value))} ${t(overlayUnit(metric))}`}
                    </span>
                    <span className={cn('t-small ms-auto', isReference ? 'text-g-muted' : gap?.ahead ? 'text-g-good' : 'text-g-text-2')}>
                      {isReference ? t('Reference') : gap?.text ?? ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {route.length >= 2 ? (
        <Suspense fallback={<div className="g-route-map" aria-hidden="true" />}>
          <CompareRouteMap route={route} dots={dots} />
        </Suspense>
      ) : null}
    </div>
  );
}

import { t, tk, ltr } from '../../i18n/i18n.ts';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MoveHorizontal } from 'lucide-react';
import type { WorkoutStreamPointDto } from '../../api/contracts';
import {
  availableOverlayMetrics,
  buildOverlaySeries,
  buildScrubTrack,
  formatOverlayValue,
  OVERLAY_STORAGE_KEY,
  overlayAreaPath,
  overlayPath,
  overlayUnit,
  pointerToX,
  readoutAtX,
  resolveSelection,
  scaleY,
  sharedMaxX,
  timeXTicks,
  type OverlayMetric,
  type OverlaySeries,
  type OverlayXMode,
} from '../../utils/streamOverlay';
import { chartXTicks, formatSplitTime, formatStreamPace } from '../../utils/workoutStreams';
import { computeGradeSeries, formatGrade } from '../../utils/streamAnalysis';
import { bandLabelDetail, placePlanBands, type PlanBand, type PlanStepSpan } from '../../utils/planOverlay';
import { SegmentedControl } from '../glass';

const LABELS: Record<OverlayMetric, string> = { pace: tk('Pace'), hr: tk('Heart rate'), elevation: tk('Elevation'), grade: tk('Grade %'), cadence: tk('Cadence') };
// Five clearly different milky hues (orchid, coral, sand, mint, sky); the plan bands keep the periwinkle of --g-planned.
const COLORS: Record<OverlayMetric, string> = { pace: '#c3a6ff', hr: '#ff9bab', elevation: '#f2cf8e', grade: '#93e6b8', cadence: '#86d6f2' };
/** Legend chip tint while the metric is on: the same milky look as the status badges. */
function chipTint(color: string) {
  return { background: `color-mix(in srgb, ${color} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color} 32%, transparent)`, color: 'var(--g-text)' };
}
const PLAN_STORAGE_KEY = 'rc.streamChart.plan';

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

function readPlanPreference(): boolean {
  try {
    return window.localStorage.getItem(PLAN_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function storePlanPreference(on: boolean) {
  try {
    window.localStorage.setItem(PLAN_STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    /* storage unavailable: the choice just is not remembered */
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
export function WorkoutStreamCharts({ points, onScrub, plan }: { points: WorkoutStreamPointDto[]; onScrub?: (pointIndex: number | null) => void; plan?: PlanStepSpan[] }) {
  const available = useMemo(() => availableOverlayMetrics(points), [points]);
  const [stored, setStored] = useState<OverlayMetric[]>(() => resolveSelection(readStoredSelection(), available));
  const [mode, setMode] = useState<OverlayXMode>('distance');
  const [scrubX, setScrubX] = useState<number | null>(null);
  const [planOn, setPlanOn] = useState<boolean>(() => readPlanPreference());
  const dragPointerRef = useRef<number | null>(null);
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

  const series = useMemo(() => {
    const build = (metrics: ReadonlyArray<OverlayMetric>) =>
      metrics.map((metric) => buildOverlaySeries(points, metric, mode)).filter((entry): entry is OverlaySeries => entry !== null);
    const chosen = build(selection);
    return chosen.length > 0 ? chosen : build(resolveSelection(null, available));
  }, [points, selection, mode, available]);
  const hasTime = useMemo(() => points.some((point) => point.t > 0), [points]);
  const grades = useMemo(() => computeGradeSeries(points), [points]);
  const track = useMemo(() => buildScrubTrack(points, mode), [points, mode]);
  const bands = useMemo(() => (plan && plan.length > 0 ? placePlanBands(plan, mode, points) : []), [plan, mode, points]);
  const showPlan = planOn && bands.length > 0;

  const emit = useCallback(
    (x: number | null) => {
      setScrubX(x);
      if (!onScrub) return;
      if (x === null) onScrub(null);
      else onScrub(readoutAtX(track, points, grades, x)?.index ?? null);
    },
    [onScrub, track, points, grades],
  );

  const releaseDrag = useCallback(() => {
    const pointerId = dragPointerRef.current;
    dragPointerRef.current = null;
    if (pointerId === null) return;
    try {
      if (svgRef.current?.hasPointerCapture(pointerId)) svgRef.current.releasePointerCapture(pointerId);
    } catch {
      /* capture is a nicety */
    }
  }, []);

  // A tap anywhere outside the chart clears a readout left on screen after the finger was lifted.
  const scrubbing = scrubX !== null;
  useEffect(() => {
    if (!scrubbing) return undefined;
    const onOutside = (event: Event) => {
      if (svgRef.current && event.target instanceof Node && !svgRef.current.contains(event.target)) emit(null);
    };
    document.addEventListener('pointerdown', onOutside);
    return () => document.removeEventListener('pointerdown', onOutside);
  }, [scrubbing, emit]);

  const changeMode = useCallback(
    (next: OverlayXMode) => {
      releaseDrag();
      emit(null);
      setMode(next);
    },
    [emit, releaseDrag],
  );

  const toggle = useCallback(
    (metric: OverlayMetric) => {
      const current = selection.includes(metric);
      if (current && selection.length === 1) return; // always keep one metric visible
      const next = available.filter((entry) => (entry === metric ? !current : selection.includes(entry)));
      // The x range follows the chosen metrics, so a scrub position from before the change is dropped and any
      // finger still held on the chart is released: the next touch starts a fresh scrub.
      releaseDrag();
      emit(null);
      setStored(next);
      storeSelection(next);
    },
    [available, selection, emit, releaseDrag],
  );

  if (available.length === 0 || series.length === 0) return <p className="g-small g-muted m-0">{t('No pace, heart-rate or elevation samples for this run.')}</p>;

  const maxX = sharedMaxX(series);
  const rightAxis = series.length > 1;
  const right = rightAxis ? 46 : 12;
  const plotW = W - LEFT - right;
  const plotH = H - TOP - BOTTOM;
  const xTicks = mode === 'time' ? timeXTicks(maxX) : chartXTicks(maxX);
  const axisSeries = [series[0], rightAxis ? series[1] : null];
  const xLabel = mode === 'time' ? t('Time (min)') : t('Distance (km)');
  const xUnit = mode === 'time' ? t('min') : t('km');

  const scrubTo = (event: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const px = ((event.clientX - rect.left) / rect.width) * W;
    emit(pointerToX(px, LEFT, plotW, maxX));
  };
  const handleDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    // Any pointer is captured for the drag, so the scrub keeps following it even when it leaves the chart.
    // Vertical drags still scroll the page (touch-action: pan-y); the browser then cancels the pointer.
    dragPointerRef.current = event.pointerId;
    try {
      svgRef.current?.setPointerCapture(event.pointerId);
    } catch {
      /* capture is a nicety */
    }
    scrubTo(event);
  };
  const handleMove = (event: PointerEvent<SVGSVGElement>) => {
    // A mouse scrubs on hover; touch and pen only while that pointer is down on the chart.
    if (event.pointerType === 'mouse' || dragPointerRef.current === event.pointerId) scrubTo(event);
  };
  // A lifted finger, a browser-initiated cancel or a lost capture ends the drag. The readout stays on the last
  // point (so it can be read) and the next touch on the chart scrubs again; a tap outside clears it.
  const handleUp = (event: PointerEvent<SVGSVGElement>) => {
    if (dragPointerRef.current !== null && dragPointerRef.current !== event.pointerId) return;
    releaseDrag();
  };
  const handleKey = (event: KeyboardEvent<SVGSVGElement>) => {
    const step = (event.shiftKey ? maxX / 10 : maxX / 100);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const base = scrubX ?? 0;
      emit(Math.min(maxX, Math.max(0, base + (event.key === 'ArrowRight' ? step : -step))));
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      emit(event.key === 'Home' ? 0 : maxX);
    } else if (event.key === 'Escape') {
      emit(null);
    }
  };

  const crosshairX = scrubX === null ? null : LEFT + (scrubX / maxX) * plotW;
  // The readout is built from the raw stream, so it never depends on which chips are on.
  const readout = scrubX === null ? null : readoutAtX(track, points, grades, scrubX);
  const dots = readout ? series.map((entry) => {
    const own = entry.metric === 'grade' ? readout.grade : entry.metric === 'pace' ? readout.pace : entry.metric === 'hr' ? readout.hr : entry.metric === 'elevation' ? readout.elevation : pickCadence(points, readout.index);
    return own === null ? null : { entry, y: own, x: Math.min(maxX, mode === 'time' ? (readout.timeSeconds ?? 0) / 60 : (readout.distanceMeters ?? 0) / 1000) };
  }).filter((dot): dot is { entry: OverlaySeries; y: number; x: number } => dot !== null) : [];
  const paceSeries = series.find((entry) => entry.metric === 'pace') ?? null;
  const gradeSeries = series.find((entry) => entry.metric === 'grade') ?? null;
  const summary = series.map((entry) => `${t(LABELS[entry.metric])} ${rangeText(entry)} ${t(overlayUnit(entry.metric))}`).join(', ');

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="workout-stream-chart">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Chart metrics')}>
        {available.map((metric) => {
          const on = selection.includes(metric);
          return (
            <button
              key={metric}
              type="button"
              className="g-chip g-chip-sm"
              aria-pressed={on}
              onClick={() => toggle(metric)}
              data-testid={`stream-chip-${metric}`}
              style={{ minHeight: 44, ...(on ? chipTint(COLORS[metric]) : {}) }}
            >
              <span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 999, background: COLORS[metric], opacity: on ? 1 : 0.35 }} />
              <span>{t(LABELS[metric])}</span>
            </button>
          );
        })}
        {bands.length > 0 ? (
          <button
            type="button"
            className="g-chip g-chip-sm"
            aria-pressed={planOn}
            onClick={() => {
              setPlanOn(!planOn);
              storePlanPreference(!planOn);
            }}
            data-testid="stream-chip-plan"
            style={{ minHeight: 44 }}
          >
            <span aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 10, borderRadius: 3, border: '1.5px dashed var(--g-planned)', opacity: planOn ? 1 : 0.4 }} />
            <span>{t('Plan')}</span>
          </button>
        ) : null}
      </div>
      {hasTime ? (
        <SegmentedControl
          ariaLabel={t('Chart x axis')}
          value={mode}
          onChange={changeMode}
          options={[
            { value: 'distance', label: t('Distance') },
            { value: 'time', label: t('Time') },
          ]}
        />
      ) : null}
      <ScrubReadout readout={readout} points={points} metrics={available} mode={mode} />
      {/* The plot keeps the distance axis left to right whatever the page direction. */}
      <div ref={boxRef} dir="ltr" className="relative min-w-0">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          width="100%"
          height={H}
          className="block w-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
          style={{ touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
          role="img"
          tabIndex={0}
          aria-label={t('Stream chart over {axis}: {summary}', { axis: xLabel, summary })}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          onLostPointerCapture={handleUp}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') emit(null);
          }}
          onKeyDown={handleKey}
          onBlur={() => emit(null)}
          onContextMenu={(event) => event.preventDefault()}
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
                  <text key={ratio} x={x} y={TOP + ratio * plotH + 4} textAnchor={axisIndex === 0 ? 'end' : 'start'} fontSize="12" fill={COLORS[entry.metric]}>{ticks[i]}</text>
                ))}
              </g>
            );
          })}
          {xTicks.map((value) => (
            <text key={value} x={LEFT + (value / maxX) * plotW} y={H - 16} textAnchor={value === 0 ? 'start' : 'middle'} fontSize="12" fill="var(--g-text-3, #9aa0b4)">{value}</text>
          ))}
          <text x={LEFT + plotW / 2} y={H - 2} textAnchor="middle" fontSize="12" fill="var(--g-text-3, #9aa0b4)">{xLabel}</text>
          <g transform={`translate(${LEFT} ${TOP})`}>
            {showPlan ? <PlanLayer bands={bands} maxX={maxX} plotW={plotW} plotH={plotH} paceSeries={paceSeries} /> : null}
            {gradeSeries ? (
              <line x1={0} x2={plotW} y1={scaleY(gradeSeries, 0, plotH)} y2={scaleY(gradeSeries, 0, plotH)} stroke={COLORS.grade} strokeOpacity="0.45" strokeDasharray="4 4" strokeWidth="1" data-testid="stream-grade-zero" />
            ) : null}
            {series.filter((entry) => entry.metric === 'elevation').map((entry) => (
              <path key="area" d={overlayAreaPath(entry, maxX, plotW, plotH)} fill={COLORS.elevation} fillOpacity="0.16" stroke="none" data-testid="stream-elevation-area" />
            ))}
            {series.map((entry) => (
              <path
                key={entry.metric}
                d={overlayPath(entry, maxX, plotW, plotH)}
                fill="none"
                stroke={COLORS[entry.metric]}
                strokeWidth={entry.metric === 'elevation' || entry.metric === 'grade' ? 1.5 : 2.25}
                strokeOpacity={entry.metric === 'elevation' || entry.metric === 'grade' ? 0.85 : 1}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {dots.map(({ entry, y, x }) => (
              <circle key={entry.metric} cx={(x / maxX) * plotW} cy={scaleY(entry, y, plotH)} r="4.5" fill={COLORS[entry.metric]} stroke="var(--g-surface-popover, #1c1a24)" strokeWidth="1.5" />
            ))}
          </g>
          {crosshairX !== null ? (
            <g pointerEvents="none" data-testid="stream-crosshair">
              <line x1={crosshairX} x2={crosshairX} y1={TOP} y2={TOP + plotH} stroke="var(--g-text-2, #c9cde0)" strokeWidth="1.25" />
              <circle cx={crosshairX} cy={TOP} r="3" fill="var(--g-text-2, #c9cde0)" />
            </g>
          ) : null}
        </svg>
      </div>
    </div>
  );
}

function pickCadence(points: WorkoutStreamPointDto[], index: number): number | null {
  const value = points[index]?.cad;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Readout above the chart (so it never covers the finger). Numbers appear only while scrubbing, for the position
 * and every metric the run has (cadence included), whichever chips are on. Idle, the same slot holds the one hint.
 */
function ScrubReadout({ readout, points, metrics, mode }: { readout: ReturnType<typeof readoutAtX>; points: WorkoutStreamPointDto[]; metrics: ReadonlyArray<OverlayMetric>; mode: OverlayXMode }) {
  if (!readout) {
    return (
      <div className="g-tile flex min-h-[60px] items-center justify-center gap-2 px-3 py-2.5 text-center" data-testid="stream-chart-tooltip" data-idle="true">
        <MoveHorizontal aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted" />
        <p className="g-small g-muted m-0">{t('Touch or hover the chart to see values and the point on the map.')}</p>
      </div>
    );
  }
  const cadence = pickCadence(points, readout.index);
  const cells: Array<{ key: string; label: string; value: string; color: string }> = [
    mode === 'time'
      ? { key: 'time', label: t('Time'), value: readout.timeSeconds != null ? formatSplitTime(readout.timeSeconds) : '—', color: 'var(--g-text)' }
      : { key: 'distance', label: t('km'), value: readout.distanceMeters != null ? (readout.distanceMeters / 1000).toFixed(2) : '—', color: 'var(--g-text)' },
  ];
  if (metrics.includes('pace')) cells.push({ key: 'pace', label: t('Pace'), value: readout.pace != null ? formatStreamPace(readout.pace) : '—', color: COLORS.pace });
  if (metrics.includes('hr')) cells.push({ key: 'hr', label: t('HR'), value: readout.hr != null ? String(Math.round(readout.hr)) : '—', color: COLORS.hr });
  if (metrics.includes('elevation')) cells.push({ key: 'elevation', label: t('Elevation'), value: readout.elevation != null ? String(Math.round(readout.elevation)) : '—', color: COLORS.elevation });
  if (metrics.includes('grade')) cells.push({ key: 'grade', label: t('Grade %'), value: readout.grade != null ? formatGrade(readout.grade) : '—', color: COLORS.grade });
  if (metrics.includes('cadence')) cells.push({ key: 'cadence', label: t('Cadence'), value: cadence != null ? String(Math.round(cadence)) : '—', color: COLORS.cadence });
  return (
    <div
      className="g-tile grid min-h-[60px] grid-flow-col auto-cols-fr items-center gap-x-1 px-2 py-2.5"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="stream-chart-tooltip"
    >
      {cells.map((cell) => (
        <div key={cell.key} className="flex min-w-0 flex-col items-center text-center" data-testid={`stream-readout-${cell.key}`}>
          <span className="t-caption g-muted flex items-center gap-1 whitespace-nowrap leading-tight">
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 999, background: cell.color, display: 'inline-block' }} />
            {cell.label}
          </span>
          <strong className="g-num whitespace-nowrap text-sm tabular-nums leading-snug">{ltr(cell.value)}</strong>
        </div>
      ))}
    </div>
  );
}

const BAND_FILL: Record<PlanBand['kind'], number> = { work: 0.16, recovery: 0.05, warmup: 0.08, cooldown: 0.08 };

/** Planned steps as background bands along x, plus the dashed target pace box on the pace scale. */
function PlanLayer({ bands, maxX, plotW, plotH, paceSeries }: { bands: PlanBand[]; maxX: number; plotW: number; plotH: number; paceSeries: OverlaySeries | null }) {
  return (
    <g data-testid="stream-plan-layer">
      {bands.map((band) => {
        const startX = Math.max(0, Math.min(maxX, band.startX));
        const endX = Math.max(0, Math.min(maxX, band.endX));
        if (endX <= startX) return null;
        const x = (startX / maxX) * plotW;
        const width = ((endX - startX) / maxX) * plotW;
        const detail = band.kind === 'work' ? bandLabelDetail(width) : 'none';
        const mid = band.fastest != null && band.slowest != null ? (band.fastest + band.slowest) / 2 : null;
        const labelText = detail === 'full' && mid != null ? `${band.label} ${formatStreamPace(mid)}` : detail === 'none' ? '' : band.label;
        let targetTop = 0;
        let targetHeight = 0;
        if (paceSeries && band.fastest != null && band.slowest != null) {
          targetTop = scaleY(paceSeries, band.fastest, plotH);
          targetHeight = Math.max(4, scaleY(paceSeries, band.slowest, plotH) - targetTop);
        }
        return (
          <g key={band.key} data-testid={`stream-plan-band-${band.stepIndex}`} data-kind={band.kind}>
            <rect x={x} y={0} width={width} height={plotH} fill="var(--g-planned)" fillOpacity={BAND_FILL[band.kind]} />
            <line x1={x} x2={x} y1={0} y2={plotH} stroke="var(--g-planned)" strokeOpacity="0.35" strokeWidth="1" />
            {targetHeight > 0 ? (
              <rect x={x + 1} y={targetTop} width={Math.max(0, width - 2)} height={targetHeight} rx="3" fill="none" stroke="var(--g-planned)" strokeWidth="1.25" strokeDasharray="4 3" />
            ) : null}
            {labelText ? <text x={x + width / 2} y={11} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--g-planned)">{labelText}</text> : null}
          </g>
        );
      })}
    </g>
  );
}

import { dirFor, getLang, t, tk, ltr } from '../../i18n/i18n.ts';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Brackets, Crosshair, RotateCcw, X, ZoomIn } from 'lucide-react';
import type { WorkoutStreamPointDto } from '../../api/contracts';
import { buildScrubTrack, type OverlayXMode } from '../../utils/streamOverlay';
import { formatSplitTime, formatStreamPace } from '../../utils/workoutStreams';
import { computeGradeSeries, formatGrade } from '../../utils/streamAnalysis';
import { placePlanBands, type PlanStepSpan } from '../../utils/planOverlay';
import {
  availableStripMetrics,
  axisTicks,
  buildStripSeries,
  indexAtRatio,
  kmSegments,
  matchSegment,
  normalizeRange,
  planSegments,
  rangeStats,
  sameRange,
  segmentAt,
  stepSegment,
  stripAreaPath,
  stripPath,
  stripValueAt,
  stripY,
  snapStripScale,
  trackDomain,
  xAtIndex,
  xToPx,
  type IndexRange,
  type RangeStats,
  type StripMetric,
  type StripSegment,
  type StripSeries,
  type XDomain,
} from '../../utils/streamStrips';
import { SegmentedControl } from '../glass';

// Sketch A (approved 2026-10-19): the map, then one strip per metric on a shared x axis. Dragging marks a stretch
// (like a Grafana range) or follows a point; the stretch can be zoomed so it fills the strips and the map.

const NAMES: Record<StripMetric, string> = { pace: tk('Pace'), hr: tk('Heart rate'), elevation: tk('Elevation'), cadence: tk('Cadence') };
const UNITS: Record<StripMetric, string> = { pace: tk('/km'), hr: tk('bpm'), elevation: tk('m'), cadence: tk('spm') };
// Four clearly different milky hues (orchid, coral, sand, sky); grade is mint; the plan keeps the periwinkle of --g-planned.
const COLORS: Record<StripMetric | 'grade', string> = { pace: '#c3a6ff', hr: '#ff9bab', elevation: '#f2cf8e', cadence: '#86d6f2', grade: '#93e6b8' };
const SELECTION_COLOR = '#e3a0ff';

/** Drawing width before the strips are measured (tests, first paint). */
const DEFAULT_W = 640;
/** Strip plot height in CSS pixels: compact on a phone, roomier from a tablet. */
export function stripHeightFor(width: number): number {
  // About the proportion of Garmin Connect's run charts (2026-11-30): tall enough for four round values.
  return width < 520 ? 112 : 140;
}
/** Room under a strip for its x values and, below them, the axis name (like Garmin Connect). */
const TICK_SPACE = 38;
/** Least room between two value labels at the side, so 12px numbers never touch. */
const Y_TICK_GAP_PX = 24;
/** Width of the value column at the left of the strips (the run starts right after it). */
export function yGutterFor(width: number): number {
  return width < 520 ? 34 : 44;
}
/** A press that travels less than this is a tap (selects the segment under it). */
const DRAG_THRESHOLD_PX = 6;

type Tool = 'point' | 'range';

export interface RouteDataView {
  /** The chart point (point tool). */
  scrubIndex: number | null;
  /** The selected stretch (range tool). */
  range: IndexRange | null;
  /** The zoomed stretch. */
  focus: IndexRange | null;
}

function formatValue(metric: StripMetric, value: number): string {
  return metric === 'pace' ? formatStreamPace(value) : String(Math.round(value));
}

function segmentName(segment: StripSegment, progression: boolean): string {
  switch (segment.kind) {
    case 'work':
      return progression ? t('Segment {number}', { number: segment.number ?? '' }) : t('Rep {number}', { number: segment.number ?? '' });
    case 'warmup':
      return t('Warm-up');
    case 'cooldown':
      return t('Cool-down');
    case 'recovery':
      return t('Recovery');
    default:
      return t('Km {number}', { number: segment.number ?? '' });
  }
}

function kmText(meters: number | null | undefined): string {
  return typeof meters === 'number' && Number.isFinite(meters) ? (meters / 1000).toFixed(2) : '—';
}

/**
 * The route-and-data card body. `renderMap` draws the map (lazy-loaded by the section) with the current
 * point, range and zoom, so the map and the strips always show the same stretch.
 */
export function WorkoutRouteData({ points, plan, progression = false, renderMap }: { points: WorkoutStreamPointDto[]; plan?: PlanStepSpan[]; progression?: boolean; renderMap: (view: RouteDataView) => ReactNode }) {
  const metrics = useMemo(() => availableStripMetrics(points), [points]);
  const hasTime = useMemo(() => points.some((point) => point.t > 0) && buildScrubTrack(points, 'time').xs.length > 1, [points]);
  const [mode, setMode] = useState<OverlayXMode>('distance');
  // Owner's call (2026-11-30): a touch on the chart shows the values at one place by default.
  const [tool, setTool] = useState<Tool>('point');
  const [pointIndex, setPointIndex] = useState<number | null>(null);
  const [selection, setSelection] = useState<IndexRange | null>(null);
  const [zoom, setZoom] = useState<IndexRange | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ pointerId: number; anchor: number; startX: number; moved: boolean } | null>(null);
  const [W, setW] = useState(DEFAULT_W);
  const plotH = stripHeightFor(W);
  const gutter = yGutterFor(W);
  const plotW = W - gutter;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const width = Math.round(host.getBoundingClientRect().width);
      if (width > 0) setW(width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [metrics.length]);

  const track = useMemo(() => buildScrubTrack(points, mode), [points, mode]);
  const distanceTrack = useMemo(() => buildScrubTrack(points, 'distance'), [points]);
  const domain = useMemo(() => trackDomain(track, zoom), [track, zoom]);
  const grades = useMemo(() => computeGradeSeries(points), [points]);
  const planSegs = useMemo(() => planSegments(plan, distanceTrack), [plan, distanceTrack]);
  const kmSegs = useMemo(() => kmSegments(distanceTrack), [distanceTrack]);
  // Arrow keys walk the planned steps when the run has a plan, otherwise the kilometres.
  const segments = planSegs.length > 0 ? planSegs : kmSegs;
  const bands = useMemo(() => (plan && plan.length > 0 ? placePlanBands(plan, mode, points).filter((band) => band.kind === 'work') : []), [plan, mode, points]);
  const bucketCount = Math.max(24, Math.min(480, Math.round(W / 2.5)));
  const series = useMemo(() => {
    if (!domain) return [];
    return metrics.map((metric) => buildStripSeries(points, track, metric, domain, bucketCount)).filter((entry): entry is StripSeries => entry !== null);
  }, [metrics, points, track, domain, bucketCount]);
  const wholeStats = useMemo(() => rangeStats(points, { start: 0, end: points.length - 1 }), [points]);
  const shownSelection = tool === 'range' ? selection : null;
  const selectionStats = useMemo(() => (shownSelection ? rangeStats(points, shownSelection) : null), [points, shownSelection]);
  const shownPoint = tool === 'point' ? pointIndex : null;

  const releaseDrag = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    try {
      if (hostRef.current?.hasPointerCapture(drag.pointerId)) hostRef.current.releasePointerCapture(drag.pointerId);
    } catch {
      /* capture is a nicety */
    }
  }, []);

  const changeMode = useCallback((next: OverlayXMode) => {
    // Point, selection and zoom are stream indexes, so they stay put across km and time.
    releaseDrag();
    setMode(next);
  }, [releaseDrag]);
  const changeTool = useCallback((next: Tool) => {
    releaseDrag();
    setTool(next);
  }, [releaseDrag]);

  const indexAt = (clientX: number): number | null => {
    const rect = hostRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || !domain) return null;
    // The data strips run left to right like the watch: the start of the run is at the left edge.
    const inner = rect.width - gutter;
    return inner > 0 ? indexAtRatio(track, domain, (clientX - rect.left - gutter) / inner) : null;
  };

  const handleDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const index = indexAt(event.clientX);
    if (index === null) return;
    // Captured, so the drag keeps following the finger off the strips; a vertical swipe still scrolls (pan-y),
    // and the browser then cancels the pointer.
    dragRef.current = { pointerId: event.pointerId, anchor: index, startX: event.clientX, moved: false };
    try {
      hostRef.current?.setPointerCapture(event.pointerId);
    } catch {
      /* capture is a nicety */
    }
    if (tool === 'point') setPointIndex(index);
  };
  const handleMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (tool === 'point') {
      // A mouse follows on hover; touch and pen while pressed.
      if (event.pointerType !== 'mouse' && drag?.pointerId !== event.pointerId) return;
      const index = indexAt(event.clientX);
      if (index !== null) setPointIndex(index);
      return;
    }
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) >= DRAG_THRESHOLD_PX) drag.moved = true;
    if (!drag.moved) return;
    const index = indexAt(event.clientX);
    if (index !== null && index !== drag.anchor) setSelection(normalizeRange(drag.anchor, index));
  };
  const handleUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    // A tap selects the planned step (or the kilometre) under it.
    if (tool === 'range' && !drag.moved) {
      const segment = segmentAt(planSegs, drag.anchor) ?? segmentAt(kmSegs, drag.anchor);
      if (segment) setSelection(segment.range);
    }
    releaseDrag();
  };
  // A cancelled pointer (page scroll) or a lost capture ends the drag without a tap.
  const handleCancel = () => releaseDrag();

  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!domain) return;
    if (event.key === 'Escape') {
      if (tool === 'point') setPointIndex(null);
      else setSelection(null);
      return;
    }
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (tool === 'range') {
      if (step === 0) return;
      event.preventDefault();
      const next = stepSegment(segments, selection, step as 1 | -1);
      if (next) setSelection(next.range);
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      setPointIndex(indexAtRatio(track, domain, event.key === 'Home' ? 0 : 1));
      return;
    }
    if (step === 0) return;
    event.preventDefault();
    const current = pointIndex === null ? null : xAtIndex(track, pointIndex);
    const from = current === null ? (step > 0 ? 0 : 1) : (current - domain.min) / (domain.max - domain.min);
    setPointIndex(indexAtRatio(track, domain, from + step * (event.shiftKey ? 0.1 : 0.01)));
  };

  const view: RouteDataView = { scrubIndex: shownPoint, range: shownSelection, focus: zoom };
  const map = renderMap(view);
  const ticks = domain ? axisTicks(domain, mode, W < 420 ? 5 : 7) : [];
  const pointX = shownPoint !== null ? xAtIndex(track, shownPoint) : null;
  const crossPx = domain && pointX !== null && pointX >= domain.min && pointX <= domain.max ? xToPx(domain, pointX, plotW) : null;
  const selectionPx = domain && shownSelection ? selectionPixels(track, domain, shownSelection, plotW) : null;
  const hintId = 'route-data-hint';
  const hint = tool === 'point'
    ? t('Drag across the charts to see values and the point on the map')
    : planSegs.length > 0
      ? t('Drag across the charts to mark a segment · a tap selects a workout segment')
      : t('Drag across the charts to mark a segment · a tap selects a km');

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="route-data">
      <h2 id="stream-chart-heading" className="g-label m-0">{t('Route and data')}</h2>

      {map}

      {series.length === 0 || !domain ? (
        <p className="g-small g-muted m-0">{t('No pace, heart-rate or elevation samples for this run.')}</p>
      ) : (
        <>
          {/* One quiet row (sketch A, 2026-10-20): axis and tool pills; "Whole run" only once zoomed in. */}
          <div className="g-rd-controls" data-testid="route-data-controls" data-capture-skip="true">
            {hasTime ? (
              <SegmentedControl
                className="g-seg-mini"
                ariaLabel={t('Chart x axis')}
                value={mode}
                onChange={changeMode}
                options={[
                  { value: 'distance', label: t('Distance') },
                  { value: 'time', label: t('Time') },
                ]}
              />
            ) : null}
            <SegmentedControl
              className="g-seg-mini"
              ariaLabel={t('Chart tool')}
              value={tool}
              onChange={changeTool}
              options={[
                { value: 'point', label: t('Position'), icon: <Crosshair /> },
                { value: 'range', label: t('Segment'), icon: <Brackets /> },
              ]}
            />
            {zoom ? (
              <button type="button" className="g-rd-reset" onClick={() => setZoom(null)} data-testid="route-data-unzoom">
                <RotateCcw aria-hidden="true" />
                {t('Whole run')}
              </button>
            ) : null}
          </div>

          <div aria-live="polite" aria-atomic="true" data-testid="route-data-readout" data-capture-skip="true">
            {tool === 'point' && shownPoint !== null ? (
              <PointReadout
                points={points}
                index={shownPoint}
                segment={segmentAt(planSegs, shownPoint) ?? segmentAt(kmSegs, shownPoint)}
                progression={progression}
                onClear={() => setPointIndex(null)}
              />
            ) : shownSelection && selectionStats ? (
              <SelectionSummary
                points={points}
                range={shownSelection}
                stats={selectionStats}
                name={(() => {
                  const match = matchSegment(planSegs, shownSelection) ?? matchSegment(kmSegs, shownSelection);
                  return match ? segmentName(match, progression) : t('Selected segment');
                })()}
                zoomed={sameRange(zoom, shownSelection)}
                onZoom={() => setZoom(shownSelection)}
                onClear={() => setSelection(null)}
              />
            ) : null}
          </div>
          {/* Idle, the same slot holds the one hint; it also describes the strips for screen readers. */}
          <p id={hintId} data-capture-skip="true" className={`g-rd-hint m-0${(tool === 'point' && shownPoint !== null) || shownSelection ? ' sr-only' : ''}`}>{hint}</p>

          {/* The data strips run left to right (start at the left edge), so the box is ltr. */}
          <div
            ref={hostRef}
            dir="ltr"
            className="g-rd-strips"
            data-tool={tool}
            role="group"
            tabIndex={0}
            aria-label={t('Run charts')}
            aria-describedby={hintId}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            onPointerCancel={handleCancel}
            onLostPointerCapture={handleCancel}
            onDoubleClick={() => setZoom(null)}
            onKeyDown={handleKey}
            onContextMenu={(event) => event.preventDefault()}
            style={{ touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
            data-testid="route-data-strips"
          >
            {series.map((entry) => {
              return (
                <Strip
                  key={entry.metric}
                  series={entry}
                  domain={domain}
                  width={W}
                  gutter={gutter}
                  plotH={plotH}
                  ticks={ticks}
                  axisName={mode === 'distance' ? t('Distance (km)') : t('Time')}
                  bands={bands}
                  selectionPx={selectionPx}
                  crossPx={crossPx}
                  value={stripValue(entry.metric, { points, grades, point: shownPoint, selection: selectionStats, whole: wholeStats })}
                  dotValue={shownPoint !== null && crossPx !== null ? stripValueAt(points, shownPoint, entry.metric) : null}
                />
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function selectionPixels(track: ReturnType<typeof buildScrubTrack>, domain: XDomain, range: IndexRange, width: number): { left: number; right: number } | null {
  const start = xAtIndex(track, range.start);
  const end = xAtIndex(track, range.end);
  if (start === null || end === null || end < domain.min || start > domain.max) return null;
  const left = Math.max(0, xToPx(domain, Math.max(domain.min, start), width));
  const right = Math.min(width, xToPx(domain, Math.min(domain.max, end), width));
  return right > left ? { left, right } : { left, right: left + 1 };
}

interface StripValue {
  /** Small text ahead of the number ("Average", "Climb"). */
  label: string | null;
  number: string;
  unit: string;
  /** Elevation at a point also shows the grade. */
  grade: string | null;
}

function stripValue(
  metric: StripMetric,
  { points, grades, point, selection, whole }: { points: WorkoutStreamPointDto[]; grades: Array<number | null>; point: number | null; selection: RangeStats | null; whole: RangeStats },
): StripValue | null {
  if (point !== null) {
    const value = stripValueAt(points, point, metric);
    if (value === null) return { label: null, number: '—', unit: '', grade: null };
    return { label: null, number: formatValue(metric, value), unit: t(UNITS[metric]), grade: metric === 'elevation' ? formatGrade(grades[point] ?? null) : null };
  }
  const stats = selection ?? whole;
  if (metric === 'elevation') {
    return stats.climb === null ? null : { label: t('Climb'), number: `+${Math.round(stats.climb)}`, unit: t('m'), grade: null };
  }
  const value = metric === 'pace' ? stats.pace : metric === 'hr' ? stats.hr : stats.cadence;
  if (value === null) return null;
  return { label: selection ? t('Segment average') : t('Average'), number: formatValue(metric, value), unit: t(UNITS[metric]), grade: null };
}

function Strip({
  series: rawSeries,
  domain,
  width: fullWidth,
  gutter,
  plotH,
  ticks,
  axisName,
  bands,
  selectionPx,
  crossPx,
  value,
  dotValue,
}: {
  series: StripSeries;
  domain: XDomain;
  width: number;
  /** The value column at the left; the plot fills the rest. */
  gutter: number;
  plotH: number;
  ticks: ReturnType<typeof axisTicks> | null;
  /** What the values under the strip count: "Distance (km)" or "Time". */
  axisName: string;
  bands: ReturnType<typeof placePlanBands>;
  selectionPx: { left: number; right: number } | null;
  crossPx: number | null;
  value: StripValue | null;
  dotValue: number | null;
}) {
  const { metric } = rawSeries;
  const width = fullWidth - gutter;
  const inner = plotH - 6;
  // Round values on faint gridlines, like Garmin Connect: the scale starts and ends on a labelled value and every
  // gap is the same height; as many labels as the strip height holds without crowding.
  const { series, ticks: yTicks } = useMemo(
    () => snapStripScale(rawSeries, Math.max(2, Math.floor(inner / Y_TICK_GAP_PX) + 1)),
    [rawSeries, inner],
  );
  const line = useMemo(() => stripPath(series, domain, width, inner), [series, domain, width, inner]);
  const area = useMemo(() => (metric === 'elevation' ? stripAreaPath(series, domain, width, inner) : ''), [metric, series, domain, width, inner]);
  const height = plotH + (ticks ? TICK_SPACE : 0);
  return (
    <div className="g-rd-strip" data-testid={`route-data-strip-${metric}`}>
      {/* The header reads in the page direction; the plot below runs left to right from the start of the run. */}
      <div className="g-rd-strip-head" dir={dirFor(getLang())}>
        <span className="g-rd-strip-name">
          <span aria-hidden="true" className="g-rd-dot" style={{ background: COLORS[metric] }} />
          {t(NAMES[metric])}
        </span>
        {value ? (
          <span className="g-rd-strip-value">
            {value.label ? <small>{value.label}</small> : null}
            <span className="g-num">{ltr(value.number)}</span>
            {value.unit ? <small>{value.unit}</small> : null}
            {value.grade ? (
              <>
                <small>· {t('Grade')}</small>
                <span className="g-num" style={{ color: COLORS.grade }}>{ltr(value.grade)}</span>
              </>
            ) : null}
          </span>
        ) : null}
      </div>
      <svg width={fullWidth} height={height} viewBox={`0 0 ${fullWidth} ${height}`} className="block w-full overflow-visible" aria-hidden="true">
        {yTicks.map((tick) => {
          const y = 3 + stripY(series, tick.value, inner);
          return (
            <g key={tick.value} data-testid="route-data-y-tick">
              <line x1={gutter} x2={fullWidth} y1={y} y2={y} stroke="var(--g-text)" strokeOpacity={0.14} strokeWidth={1} strokeDasharray="2 4" />
              <text x={gutter - 6} y={y} dy="0.35em" textAnchor="end" className="g-rd-tick">{tick.label}</text>
            </g>
          );
        })}
        <g transform={`translate(${gutter} 0)`}>
        {bands.map((band) => {
          const left = Math.max(0, xToPx(domain, band.startX, width));
          const right = Math.min(width, xToPx(domain, band.endX, width));
          return right > left ? <rect key={band.key} x={left} y={0} width={right - left} height={plotH} rx={3} fill="var(--g-planned)" fillOpacity={0.13} data-testid="route-data-plan-band" /> : null;
        })}
        {selectionPx ? (
          <g data-testid="route-data-selection">
            <rect x={selectionPx.left} y={0} width={selectionPx.right - selectionPx.left} height={plotH} fill={SELECTION_COLOR} fillOpacity={0.2} />
            <line x1={selectionPx.left} x2={selectionPx.left} y1={0} y2={plotH} stroke={SELECTION_COLOR} strokeWidth={1.5} />
            <line x1={selectionPx.right} x2={selectionPx.right} y1={0} y2={plotH} stroke={SELECTION_COLOR} strokeWidth={1.5} />
          </g>
        ) : null}
        <line x1={0} x2={width} y1={plotH} y2={plotH} stroke="var(--g-hair)" strokeWidth={1} />
        <g transform="translate(0 3)">
          {area ? <path d={area} fill={COLORS.elevation} fillOpacity={0.16} stroke="none" /> : null}
          <path d={line} fill="none" stroke={COLORS[metric]} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
          {crossPx !== null && dotValue !== null ? (
            <circle cx={crossPx} cy={stripY(series, dotValue, inner)} r={4} fill={COLORS[metric]} stroke="#1c1a24" strokeWidth={1.5} />
          ) : null}
        </g>
        {crossPx !== null ? <line x1={crossPx} x2={crossPx} y1={0} y2={plotH} stroke="rgba(246,243,250,.7)" strokeWidth={1.2} data-testid="route-data-crosshair" /> : null}
        </g>
        {ticks?.map((tick) => {
          const x = xToPx(domain, tick.value, width);
          const anchor = x < 16 ? 'start' : x > width - 16 ? 'end' : 'middle';
          return (
            <text key={tick.value} x={gutter + Math.min(width, Math.max(0, x))} y={plotH + 15} textAnchor={anchor} className="g-rd-tick">{tick.label}</text>
          );
        })}
        {ticks ? (
          <text x={gutter + width / 2} y={plotH + 33} textAnchor="middle" direction={dirFor(getLang())} className="g-rd-tick" data-testid="route-data-x-name">{axisName}</text>
        ) : null}
      </svg>
    </div>
  );
}

function PointReadout({ points, index, segment, progression, onClear }: { points: WorkoutStreamPointDto[]; index: number; segment: StripSegment | null; progression: boolean; onClear: () => void }) {
  const point = points[index];
  return (
    <div className="g-rd-readout">
      <span className="g-rd-where">
        <span className="g-num">{ltr(kmText(point?.d))}</span>
        <small>{t('km')}</small>
        <span aria-hidden="true">·</span>
        <span className="g-num">{ltr(formatSplitTime(point?.t))}</span>
      </span>
      <span className="flex items-center gap-2">
        {segment ? <span className="g-rd-chip" data-kind={segment.kind}>{segmentName(segment, progression)}</span> : null}
        <button type="button" className="g-icon-btn g-rd-clear" aria-label={t('Clear point')} title={t('Clear point')} onClick={onClear}>
          <X aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}

function SelectionSummary({ points, range, stats, name, zoomed, onZoom, onClear }: { points: WorkoutStreamPointDto[]; range: IndexRange; stats: RangeStats; name: string; zoomed: boolean; onZoom: () => void; onClear: () => void }) {
  // S2 (2026-10-20): four main numbers in one row, pace first; cadence and climb on a quiet second line.
  const main: Array<{ key: string; label: string; value: string }> = [];
  if (stats.pace !== null) main.push({ key: 'pace', label: t('Pace'), value: formatStreamPace(stats.pace) });
  if (stats.seconds !== null) main.push({ key: 'time', label: t('Time'), value: formatSplitTime(stats.seconds) });
  if (stats.distanceMeters !== null) main.push({ key: 'distance', label: t('Distance (km)'), value: kmText(stats.distanceMeters) });
  if (stats.hr !== null) main.push({ key: 'hr', label: t('HR'), value: String(Math.round(stats.hr)) });
  const extra: Array<{ key: string; label: string; value: string }> = [];
  if (stats.cadence !== null) extra.push({ key: 'cadence', label: t('Cadence'), value: String(Math.round(stats.cadence)) });
  if (stats.climb !== null) extra.push({ key: 'climb', label: t('Climb (m)'), value: String(Math.round(stats.climb)) });
  return (
    <div className="g-rd-summary" data-testid="route-data-summary">
      <div className="flex min-w-0 items-center gap-2">
        <p className="g-rd-summary-name m-0">
          <span aria-hidden="true" className="g-rd-summary-mark" />
          <bdi className="truncate">{name}</bdi>
          <small>· {ltr(`${kmText(points[range.start]?.d)}–${kmText(points[range.end]?.d)}`)} {t('km')}</small>
        </p>
        <span className="ms-auto flex shrink-0 items-center gap-1.5">
          {zoomed ? null : (
            <button type="button" className="g-icon-btn g-rd-clear" aria-label={t('Zoom to segment')} title={t('Zoom to segment')} onClick={onZoom} data-testid="route-data-zoom">
              <ZoomIn aria-hidden="true" />
            </button>
          )}
          <button type="button" className="g-icon-btn g-rd-clear" aria-label={t('Clear selection')} title={t('Clear selection')} onClick={onClear}>
            <X aria-hidden="true" />
          </button>
        </span>
      </div>
      <dl className="g-rd-grid m-0">
        {main.map((tile) => (
          <div key={tile.key} data-testid={`route-data-stat-${tile.key}`}>
            <dt>{tile.label}</dt>
            <dd className="g-num m-0">{ltr(tile.value)}</dd>
          </div>
        ))}
      </dl>
      {extra.length > 0 ? (
        <dl className="g-rd-extra m-0">
          {extra.map((tile) => (
            <div key={tile.key} data-testid={`route-data-stat-${tile.key}`}>
              <dt>{tile.label}</dt>
              <dd className="g-num m-0">{ltr(tile.value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

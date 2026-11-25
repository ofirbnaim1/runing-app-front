// Chart primitives of the Progress screen: a measured-width SVG line chart and the volume-against-plan bars.
// Time runs left (old) to right (new) inside an LTR box; the y axis sits on the right edge. Hover, touch or
// arrow keys pick a point and show a small readout; on touch the readout stays until the next touch.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cn } from '../ui/utils';

export const CHART_COLORS = {
  done: '#e58bff',
  prev: '#9e97ae',
  plan: 'rgba(203,196,216,.6)',
  grid: 'rgba(255,255,255,.07)',
  base: 'rgba(255,255,255,.18)',
  pace: '#8fc8ff',
  fit: '#8be5b6',
  surface: '#1f1d27',
  hatchOn: 'rgba(229,139,255,.6)',
  hatchOff: 'rgba(229,139,255,.16)',
} as const;

const AXIS_STYLE = { fontSize: 'var(--t-caption)', fontWeight: 500, fill: 'var(--g-muted)', fontFamily: 'var(--g-font)' } as const;
const FALLBACK_WIDTH = 326;
/** About the width of a pace label such as "5:45", for keeping the line clear of it. */
const END_LABEL_WIDTH = 34;

/**
 * The plot is drawn left to right, so a Hebrew label is isolated with its own direction (first strong
 * character): "א׳" keeps its mark on the left, while "16.8" stays as written.
 */
const isolate = (text: string) => `\u2068${text}\u2069`;

function useMeasuredWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const read = () => {
      const next = Math.round(node.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

type FrameProps = {
  length: number;
  /** X of slot `index` in pixels. */
  xAt: (index: number) => number;
  width: number;
  height: number;
  ariaLabel: string;
  tooltip: (index: number) => ReactNode;
  onActive?: (index: number | null) => void;
  children: (active: number | null) => ReactNode;
  measureRef: (node: HTMLDivElement | null) => void;
  testId?: string;
};

/** The interactive box around a chart SVG: nearest-slot picking, keyboard, and the readout. */
function ChartFrame({ length, xAt, width, height, ariaLabel, tooltip, onActive, children, measureRef, testId }: FrameProps) {
  // The picked slot is kept with the length it was picked on: when the period changes under an open readout (a finger
  // leaves it open), a slot of the old period must not be read from the new, shorter data.
  const [picked, setPicked] = useState<{ index: number; length: number } | null>(null);
  const active = picked !== null && picked.length === length ? picked.index : null;
  const setActive = (index: number | null) => setPicked(index === null ? null : { index, length });
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [tipWidth, setTipWidth] = useState(160);
  const tipId = useId();

  useLayoutEffect(() => {
    if (active !== null && tipRef.current) setTipWidth(tipRef.current.offsetWidth || 160);
  }, [active]);
  useEffect(() => {
    onActive?.(active);
  }, [active, onActive]);

  const pick = (clientX: number, target: Element) => {
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || length <= 0) return;
    const x = ((clientX - rect.left) / rect.width) * width;
    let best = 0;
    let distance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < length; index += 1) {
      const gap = Math.abs(xAt(index) - x);
      if (gap < distance) {
        distance = gap;
        best = index;
      }
    }
    setActive(best);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (length <= 0) return;
    const last = length - 1;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = active === null ? last : Math.min(last, active + 1);
    else if (event.key === 'ArrowLeft') next = active === null ? last : Math.max(0, active - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else if (event.key === 'Escape') {
      setActive(null);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  const left = active === null ? 0 : Math.min(width - tipWidth / 2, Math.max(tipWidth / 2, xAt(active)));

  return (
    <div
      ref={measureRef}
      className="relative min-w-0 touch-pan-y rounded-g-md outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-[var(--g-accent)]"
      role="group"
      aria-label={ariaLabel}
      aria-describedby={active !== null ? tipId : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
      data-testid={testId}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="block max-w-full overflow-visible"
        style={{ direction: 'ltr' }}
        aria-hidden="true"
        onPointerMove={(event: PointerEvent<SVGSVGElement>) => pick(event.clientX, event.currentTarget)}
        onPointerDown={(event: PointerEvent<SVGSVGElement>) => pick(event.clientX, event.currentTarget)}
        onPointerLeave={(event: PointerEvent<SVGSVGElement>) => {
          if (event.pointerType === 'mouse') setActive(null);
        }}
      >
        {children(active)}
      </svg>
      {active !== null ? (
        <div
          ref={tipRef}
          id={tipId}
          role="status"
          className="g-solid pointer-events-none absolute top-0 z-10 flex w-max max-w-[240px] -translate-x-1/2 flex-col gap-0.5 rounded-g-md px-3 py-2 text-[14px] leading-snug text-g-text-2 shadow-[var(--g-lift-solid)]"
          style={{ left }}
          data-testid="progress-chart-readout"
        >
          {tooltip(active)}
        </div>
      ) : null}
    </div>
  );
}

/** One readout row: a colour key, a label and a value. */
export function ReadoutRow({ swatch, label, value }: { swatch?: ReactNode; label: ReactNode; value?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
      {swatch}
      <span>{label}</span>
      {value !== undefined ? <b className="g-num font-semibold text-g-text">{value}</b> : null}
    </span>
  );
}

export function ReadoutTitle({ children }: { children: ReactNode }) {
  return <b className="whitespace-nowrap font-semibold text-g-text">{children}</b>;
}

/** Legend / readout swatches. */
export function Swatch({ kind = 'solid', color = CHART_COLORS.done }: { kind?: 'solid' | 'dashed' | 'hatch' | 'outline'; color?: string }) {
  if (kind === 'dashed') {
    return (
      <svg width="18" height="8" aria-hidden="true" className="shrink-0">
        <line x1="1" y1="4" x2="17" y2="4" stroke={color} strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
      </svg>
    );
  }
  const style =
    kind === 'hatch'
      ? { background: `repeating-linear-gradient(135deg, ${CHART_COLORS.hatchOn} 0 2px, ${CHART_COLORS.hatchOff} 2px 4px)` }
      : kind === 'outline'
        ? { border: '1.5px dashed rgba(203,196,216,.7)' }
        : { background: color };
  return <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]" style={style} />;
}

export function ChartLegend({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[14px] text-g-text-2" aria-hidden="true">{children}</div>;
}

export function LegendItem({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5">{swatch}{children}</span>;
}

// ---- line chart ----

export type LineSeries = {
  key: string;
  values: ReadonlyArray<number | null>;
  color: string;
  dashed?: boolean;
  /** Soft gradient under the line. */
  area?: boolean;
  /** Dots: on every point, only on the last, or none. */
  dots?: 'all' | 'last' | 'none';
};

export type AxisLabel = { text: string; strong?: boolean } | null;

export type LineChartProps = {
  /** Number of x slots (a series may be shorter: the current period up to today). */
  length: number;
  series: LineSeries[];
  domain: { min: number; max: number; ticks: number[] };
  /** Draw higher values lower (pace: faster, fewer seconds, is higher). */
  invert?: boolean;
  formatTick: (value: number) => string;
  xLabel: (index: number) => AxisLabel;
  tooltip: (index: number) => ReactNode;
  ariaLabel: string;
  height?: number;
  /** A ring on one series at an index, with a caption above the plot ("today" on last period's line). */
  marker?: { seriesKey: string; index: number; label: string } | null;
  /** End labels next to the first and last point of a series. */
  endLabels?: { seriesKey: string; format: (value: number) => string } | null;
  /** Hide the y-axis tick text (the fitness line has no meaningful unit). */
  hideTicks?: boolean;
  testId?: string;
};

function linePath(values: ReadonlyArray<number | null>, x: (index: number) => number, y: (value: number) => number) {
  let path = '';
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) return;
    path += `${path ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)} `;
  });
  return path.trim();
}

export function LineChart({ length, series, domain, invert = false, formatTick, xLabel, tooltip, ariaLabel, height = 190, marker, endLabels, hideTicks, testId }: LineChartProps) {
  const { ref, width } = useMeasuredWidth();
  const gradientBase = useId().replace(/:/g, '');
  const top = marker ? 26 : 12;
  const bottom = 24;
  const left = 6;
  const right = hideTicks ? 8 : 40;
  const plotWidth = Math.max(10, width - left - right);
  const x = (index: number) => left + (length <= 1 ? plotWidth / 2 : (plotWidth * index) / (length - 1));
  const span = domain.max - domain.min || 1;
  const y = (value: number) => {
    const fraction = (value - domain.min) / span;
    return top + (height - top - bottom) * (invert ? fraction : 1 - fraction);
  };
  const baseY = invert ? y(domain.max) : y(domain.min);
  const endSeries = endLabels ? series.find((line) => line.key === endLabels.seriesKey) : undefined;
  const endPoints = endSeries ? endSeries.values.filter((value): value is number => value !== null) : [];
  const endValue = endPoints.length > 1 ? endPoints[endPoints.length - 1] : null;
  type Point = { value: number; index: number };
  // An end value sits above its point, unless the segment to its neighbour climbs through that spot
  // ("5:45" crossed by the line); then below it, when there is room above the base line.
  const endLabelY = (point: Point, neighbour: Point | undefined) => {
    const pointY = y(point.value);
    const dx = neighbour ? Math.max(1, Math.abs(x(neighbour.index) - x(point.index))) : 1;
    const rise = neighbour ? (pointY - y(neighbour.value)) * Math.min(1, END_LABEL_WIDTH / dx) : 0;
    return rise > 6 && pointY + 20 <= baseY - 2 ? pointY + 20 : pointY - 10;
  };

  return (
    <ChartFrame
      length={length}
      xAt={x}
      width={width}
      height={height}
      ariaLabel={ariaLabel}
      tooltip={tooltip}
      measureRef={(node) => {
        ref.current = node;
      }}
      testId={testId}
    >
      {(active) => (
        <>
          <defs>
            {series.filter((line) => line.area).map((line) => (
              <linearGradient key={line.key} id={`${gradientBase}-${line.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={line.color} stopOpacity={0.26} />
                <stop offset="100%" stopColor={line.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          {domain.ticks.map((tick) => {
            const isBase = invert ? tick === domain.max : tick === domain.min;
            // A tick at the height of the last value's own label would repeat it ("5:45 ● 5:45").
            const nearEnd = endValue !== null && Math.abs(y(tick) - y(endValue)) < 14;
            return (
              <g key={tick}>
                <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke={isBase ? CHART_COLORS.base : CHART_COLORS.grid} strokeWidth={1} />
                {!hideTicks && !isBase && !nearEnd ? (
                  <text x={width - right + 6} y={y(tick) + 4} textAnchor="start" style={AXIS_STYLE}>{formatTick(tick)}</text>
                ) : null}
              </g>
            );
          })}
          {Array.from({ length }, (_, index) => {
            const label = xLabel(index);
            if (!label) return null;
            const anchor = index === 0 && length > 1 ? 'start' : index === length - 1 && length > 1 ? 'end' : 'middle';
            return (
              <text key={index} x={x(index)} y={height - 6} textAnchor={anchor} style={label.strong ? { ...AXIS_STYLE, fill: 'var(--g-text)', fontWeight: 600 } : AXIS_STYLE}>
                {isolate(label.text)}
              </text>
            );
          })}
          {active !== null ? <line x1={x(active)} x2={x(active)} y1={top} y2={baseY} stroke="rgba(255,255,255,.32)" /> : null}
          {series.map((line) => {
            const path = linePath(line.values, x, y);
            if (!path) return null;
            const points = line.values.map((value, index) => ({ value, index })).filter((point): point is Point => point.value !== null);
            const last = points[points.length - 1];
            const first = points[0];
            return (
              <g key={line.key}>
                {line.area && last && first ? (
                  <path d={`${path} L${x(last.index).toFixed(1)} ${baseY} L${x(first.index).toFixed(1)} ${baseY} Z`} fill={`url(#${gradientBase}-${line.key})`} />
                ) : null}
                <path d={path} fill="none" stroke={line.color} strokeWidth={line.dashed ? 2 : 2.5} strokeDasharray={line.dashed ? '5 4' : undefined} strokeLinecap="round" strokeLinejoin="round" />
                {line.dots === 'all'
                  ? points.map((point) => (
                    <circle key={point.index} cx={x(point.index)} cy={y(point.value)} r={point === last ? 5.5 : 3} fill={point === last ? line.color : CHART_COLORS.surface} stroke={line.dashed && point !== last ? line.color : point === last ? CHART_COLORS.surface : line.color} strokeWidth={2} />
                  ))
                  : null}
                {line.dots === 'last' && last ? (
                  <circle cx={x(last.index)} cy={y(last.value)} r={line.dashed ? 4 : 5.5} fill={line.color} stroke={CHART_COLORS.surface} strokeWidth={2} />
                ) : null}
                {endLabels?.seriesKey === line.key && first && last && points.length > 1 ? (
                  <>
                    <text x={x(first.index) + 2} y={endLabelY(first, points[1])} textAnchor="start" style={{ ...AXIS_STYLE, fill: 'var(--g-text-2)' }}>{endLabels.format(first.value)}</text>
                    <text x={x(last.index) - 10} y={endLabelY(last, points[points.length - 2])} textAnchor="end" style={{ ...AXIS_STYLE, fill: 'var(--g-text)', fontWeight: 600 }}>{endLabels.format(last.value)}</text>
                  </>
                ) : null}
                {active !== null && line.values[active] !== null && line.values[active] !== undefined ? (
                  <circle cx={x(active)} cy={y(line.values[active] as number)} r={4.5} fill={line.color} stroke={CHART_COLORS.surface} strokeWidth={2} />
                ) : null}
              </g>
            );
          })}
          {marker ? (() => {
            const line = series.find((item) => item.key === marker.seriesKey);
            const value = line?.values[marker.index];
            if (value === null || value === undefined) return null;
            const mx = x(marker.index);
            return (
              <g>
                <line x1={mx} x2={mx} y1={top - 8} y2={baseY} stroke="rgba(255,255,255,.22)" strokeDasharray="2 3" />
                <circle cx={mx} cy={y(value)} r={4} fill={CHART_COLORS.surface} stroke={line?.color} strokeWidth={2} />
                <text x={mx} y={top - 12} textAnchor={mx > width - right - 30 ? 'end' : mx < left + 30 ? 'start' : 'middle'} style={{ ...AXIS_STYLE, fill: 'var(--g-text-2)' }}>{isolate(marker.label)}</text>
              </g>
            );
          })() : null}
        </>
      )}
    </ChartFrame>
  );
}

// ---- volume bars ----

export type VolumeBar = {
  key: string;
  plannedDoneKm: number;
  unplannedKm: number;
  plannedKm: number;
  isCurrent: boolean;
};

export type VolumeChartProps = {
  bars: ReadonlyArray<VolumeBar>;
  domainMax: number;
  ticks: number[];
  formatTick: (value: number) => string;
  xLabel: (index: number) => AxisLabel;
  tooltip: (index: number) => ReactNode;
  ariaLabel: string;
  height?: number;
};

function barPath(x0: number, x1: number, yTop: number, yBottom: number, rounded: boolean) {
  const radius = rounded ? Math.min(4, (yBottom - yTop) / 2, (x1 - x0) / 2) : 0;
  return `M${x0} ${yBottom} V${yTop + radius} Q${x0} ${yTop} ${x0 + radius} ${yTop} H${x1 - radius} Q${x1} ${yTop} ${x1} ${yTop + radius} V${yBottom} Z`;
}

/** Done km per week / month: planned workouts solid, unplanned runs hatched on top, the plan as a dashed tick. */
export function VolumeChart({ bars, domainMax, ticks, formatTick, xLabel, tooltip, ariaLabel, height = 200 }: VolumeChartProps) {
  const { ref, width } = useMeasuredWidth();
  const hatchId = `${useId().replace(/:/g, '')}-hatch`;
  const top = 12;
  const bottom = 24;
  const left = 2;
  const right = 34;
  const count = bars.length;
  const slot = (Math.max(10, width - left - right)) / Math.max(1, count);
  const barWidth = Math.max(4, Math.min(18, slot * 0.56));
  const cx = (index: number) => left + slot * (index + 0.5);
  const y = (value: number) => top + (height - top - bottom) * (1 - Math.min(value, domainMax) / (domainMax || 1));

  return (
    <ChartFrame
      length={count}
      xAt={cx}
      width={width}
      height={height}
      ariaLabel={ariaLabel}
      tooltip={tooltip}
      measureRef={(node) => {
        ref.current = node;
      }}
      testId="progress-volume-chart"
    >
      {(active) => (
        <>
          <defs>
            <pattern id={hatchId} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="4" height="4" fill={CHART_COLORS.hatchOff} />
              <rect width="2" height="4" fill={CHART_COLORS.hatchOn} />
            </pattern>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={left} x2={width - right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? CHART_COLORS.base : CHART_COLORS.grid} />
              {tick > 0 ? <text x={width - right + 6} y={y(tick) + 4} textAnchor="start" style={AXIS_STYLE}>{formatTick(tick)}</text> : null}
            </g>
          ))}
          {bars.map((bar, index) => {
            const x0 = cx(index) - barWidth / 2;
            const x1 = cx(index) + barWidth / 2;
            const done = bar.plannedDoneKm;
            const free = bar.unplannedKm;
            const dim = active !== null && active !== index;
            const label = xLabel(index);
            return (
              <g key={bar.key} opacity={dim ? 0.45 : 1}>
                {done > 0 ? <path d={barPath(x0, x1, y(done), y(0), free <= 0)} fill={CHART_COLORS.done} opacity={bar.isCurrent ? 1 : 0.82} /> : null}
                {free > 0 ? <path d={barPath(x0, x1, y(done + free), done > 0 ? y(done) - 2 : y(0), true)} fill={`url(#${hatchId})`} /> : null}
                {bar.plannedKm > 0 ? (
                  <line x1={x0 - 3} x2={x1 + 3} y1={y(bar.plannedKm)} y2={y(bar.plannedKm)} stroke={CHART_COLORS.plan} strokeWidth={2} strokeDasharray="3 2.5" strokeLinecap="round" />
                ) : null}
                {bar.isCurrent && bar.plannedKm > done + free ? (
                  <rect x={x0} y={y(bar.plannedKm)} width={barWidth} height={Math.max(0, y(done + free) - y(bar.plannedKm))} fill="none" stroke={CHART_COLORS.plan} strokeWidth={1.2} strokeDasharray="3 2.5" rx={3} />
                ) : null}
                {label ? (
                  <text x={cx(index)} y={height - 6} textAnchor="middle" style={label.strong ? { ...AXIS_STYLE, fill: 'var(--g-text)', fontWeight: 600 } : AXIS_STYLE}>{isolate(label.text)}</text>
                ) : null}
              </g>
            );
          })}
        </>
      )}
    </ChartFrame>
  );
}

/**
 * Stacked intensity bar (easy / moderate / hard) with the 80% target marker. It follows the reading
 * direction: in Hebrew easy fills from the right and the target sits 80% in from the right.
 */
export function IntensityBar({ easy, moderate, hard, target, targetLabel }: { easy: number; moderate: number; hard: number; target: number; targetLabel: string }) {
  return (
    <div className="relative pt-6" aria-hidden="true">
      <div className="flex h-4 gap-[2px] overflow-hidden rounded-full bg-white/[.06]">
        {[{ value: easy, color: INTENSITY_COLORS.easy }, { value: moderate, color: INTENSITY_COLORS.moderate }, { value: hard, color: INTENSITY_COLORS.hard }]
          .filter((part) => part.value > 0)
          .map((part, index) => (
            <span key={index} className={cn('h-full min-w-0 transition-[flex-basis] duration-300 motion-reduce:transition-none')} style={{ flexBasis: `${part.value}%`, background: part.color }} />
          ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-0" style={{ insetInlineStart: `${target}%` }}>
        <span className="absolute start-0 top-0 whitespace-nowrap text-[14px] leading-[18px] text-g-text-2 ltr:-translate-x-1/2 rtl:translate-x-1/2">{targetLabel}</span>
        <span className="absolute bottom-[-4px] start-0 top-[19px] border-s-[1.5px] border-dashed border-white/55" />
      </div>
    </div>
  );
}

export const INTENSITY_COLORS = {
  easy: 'rgba(169,139,255,.8)',
  moderate: 'rgba(245,199,107,.8)',
  hard: 'rgba(255,142,116,.8)',
} as const;

import { useEffect, useRef, useState } from 'react';
import { t, ltr } from '../../i18n/i18n.ts';
import type { ComplianceTone, PaceChart, PaceChartBar } from '../../utils/workoutCompliance';
import { labelEvery } from '../../utils/planOverlay';

const TONE_COLOR: Record<ComplianceTone, string> = {
  actual: 'var(--g-actual)',
  partial: 'var(--g-partial)',
  missed: 'var(--g-missed)',
  planned: 'var(--g-planned)',
  neutral: 'var(--g-text-2)',
};

export function formatChartPace(seconds: number) {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "4:30–4:40" for a range, "4:35" for a single target, null without a pace target. */
export function plannedPaceText(bar: Pick<PaceChartBar, 'plannedFastest' | 'plannedSlowest'>): string | null {
  const fast = bar.plannedFastest;
  const slow = bar.plannedSlowest;
  if (fast == null && slow == null) return null;
  const a = fast ?? (slow as number);
  const b = slow ?? a;
  return Math.round(a) === Math.round(b) ? formatChartPace(a) : `${formatChartPace(Math.min(a, b))}–${formatChartPace(Math.max(a, b))}`;
}

/** Midpoint of the planned range, for the compact label on narrow columns. */
function plannedMidText(bar: Pick<PaceChartBar, 'plannedFastest' | 'plannedSlowest'>): string | null {
  const fast = bar.plannedFastest;
  const slow = bar.plannedSlowest;
  if (fast == null && slow == null) return null;
  return formatChartPace(((fast ?? (slow as number)) + (slow ?? (fast as number))) / 2);
}

// Widths in px of the label variants at 10px tabular text.
const RANGE_LABEL_WIDTH = 58;
const SINGLE_LABEL_WIDTH = 30;
const PLOT_INSET = 44; // the pace axis gutter (start-11)

// Bars for actual pace per step (faster = taller) over the planned range drawn as a dashed band.
// Each column is a button: tap, hover or focus shows that step's planned vs actual pace and HR.
export function PaceByStepChart({ chart }: { chart: PaceChart }) {
  const gridShares = [75, 50, 25];
  const span = chart.slowestSeconds - chart.fastestSeconds;
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(320);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = Math.round(box.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const count = Math.max(1, chart.bars.length);
  const gap = width < 480 ? 4 : 8;
  const columnWidth = (width - PLOT_INSET - gap * (count - 1)) / count;
  const labelMode: 'range' | 'single' = columnWidth >= RANGE_LABEL_WIDTH ? 'range' : 'single';
  const every = labelMode === 'range' ? 1 : labelEvery(columnWidth + gap, SINGLE_LABEL_WIDTH);
  const active = chart.bars.find((bar) => bar.key === selected) ?? null;

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-3" data-testid="pace-by-step-chart">
      <div ref={boxRef} className="relative h-56 sm:h-64" role="group" aria-label={t('Pace by step: actual pace bars against the planned pace range. The step table lists the same values.')}>
        {gridShares.map((share) => (
          <div key={share} className="absolute start-0 end-0 flex items-center gap-2" style={{ bottom: `${share}%` }} aria-hidden="true">
            <span dir="ltr" className="g-num w-9 shrink-0 text-left t-caption text-g-muted">{formatChartPace(chart.slowestSeconds - (share / 100) * span)}</span>
            <span className="h-px flex-1 bg-[var(--g-hair)]" />
          </div>
        ))}
        <div className="absolute inset-y-0 start-11 end-0 flex items-end" style={{ gap }}>
          {chart.bars.map((bar, index) => {
            const top = bar.plannedTopPercent;
            const bottom = bar.plannedBottomPercent;
            const bandTop = top != null && bottom != null && top - bottom < 3 ? top + 1.5 : top;
            const bandBottom = top != null && bottom != null && top - bottom < 3 ? Math.max(0, bottom - 1.5) : bottom;
            const isActive = bar.key === selected;
            const planned = plannedPaceText(bar);
            const labelText = labelMode === 'range' ? planned : plannedMidText(bar);
            const showLabel = labelText != null && bandTop != null && index % every === 0;
            // Sit above whichever is taller, the band or the bar, so the label never lands on the bar.
            const labelBottom = Math.max(bandTop ?? 0, bar.actualPercent ?? 0);
            const spoken = [
              bar.label,
              planned ? t('planned {pace}', { pace: planned }) : null,
              bar.actualSeconds != null ? t('actual {pace}', { pace: formatChartPace(bar.actualSeconds) }) : t('not run'),
              bar.avgHr ? t('{bpm} bpm', { bpm: bar.avgHr }) : null,
            ].filter(Boolean).join(', ');
            return (
              <button
                key={bar.key}
                type="button"
                className="relative flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center rounded-md border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
                style={isActive ? { background: 'color-mix(in srgb, var(--g-planned) 12%, transparent)' } : undefined}
                aria-pressed={isActive}
                aria-label={spoken}
                onClick={() => setSelected(bar.key)}
                onMouseEnter={() => setSelected(bar.key)}
                onFocus={() => setSelected(bar.key)}
                data-testid={`pace-chart-column-${bar.key}`}
              >
                {bandTop != null && bandBottom != null ? (
                  <span className="absolute start-0 end-0 rounded-md border border-dashed" style={{ top: `${100 - bandTop}%`, bottom: `${bandBottom}%`, borderColor: 'var(--g-planned)' }} />
                ) : null}
                {bar.actualPercent != null ? (
                  <span className="relative w-3/5 max-w-7 rounded-t-md" style={{ height: `${bar.actualPercent}%`, background: TONE_COLOR[bar.tone] }} />
                ) : (
                  <span className="relative mb-0.5 h-2.5 w-2.5 rounded-sm" style={{ background: TONE_COLOR.missed }} />
                )}
                {showLabel ? (
                  <span
                    dir="ltr"
                    className="g-num pointer-events-none absolute left-1/2 whitespace-nowrap t-caption font-semibold leading-none"
                    style={{ bottom: `calc(${labelBottom}% + 3px)`, transform: 'translateX(-50%)', color: 'var(--g-planned)' }}
                    data-testid={`pace-chart-label-${bar.key}`}
                    aria-hidden="true"
                  >
                    {labelText}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex ps-11" style={{ gap }} aria-hidden="true">
        {chart.bars.map((bar) => <span key={bar.key} className="g-num min-w-0 flex-1 truncate text-center t-caption text-g-muted">{bar.label}</span>)}
      </div>
      <div className="g-small min-h-[2.75rem] rounded-xl border border-[var(--g-hair)] px-3 py-2" aria-live="polite" data-testid="pace-chart-detail">
        {active ? (
          <dl className="m-0 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <div className="flex items-baseline gap-1.5"><dt className="sr-only">{t('Step')}</dt><dd className="m-0 font-semibold text-g-text">{active.label}</dd></div>
            <div className="flex items-baseline gap-1.5"><dt className="g-muted">{t('Planned pace')}</dt><dd className="g-num m-0 text-g-text-2">{plannedPaceText(active) ? ltr(plannedPaceText(active) as string) : '—'}</dd></div>
            <div className="flex items-baseline gap-1.5"><dt className="g-muted">{t('Actual pace')}</dt><dd className="g-num m-0 font-semibold text-g-text">{active.actualSeconds != null ? ltr(formatChartPace(active.actualSeconds)) : '—'}</dd></div>
            <div className="flex items-baseline gap-1.5"><dt className="g-muted">{t('Avg HR')}</dt><dd className="g-num m-0 text-g-text-2">{active.avgHr ? ltr(`${active.avgHr} ${t('bpm')}`) : '—'}</dd></div>
          </dl>
        ) : (
          <span className="g-muted">{t('Tap a column for planned vs actual pace and heart rate.')}</span>
        )}
      </div>
      <figcaption className="g-small g-muted flex flex-wrap gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-4 rounded-sm border border-dashed" style={{ borderColor: 'var(--g-planned)' }} />{t('Planned range')}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ background: 'var(--g-actual)' }} />{t('Actual')}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ background: 'var(--g-partial)' }} />{t('Off target')}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ background: 'var(--g-missed)' }} />{t('Missed')}</span>
      </figcaption>
    </figure>
  );
}

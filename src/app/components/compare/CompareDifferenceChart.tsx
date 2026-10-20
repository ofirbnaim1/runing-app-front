import { useState } from 'react';
import { ltr, t } from '../../i18n/i18n.ts';
import { divergingTicks, formatPaceTick } from '../../utils/chartScale';
import type { ReferenceDiffPoint } from '../../utils/workoutComparisonSummary';
import type { CompareSeries } from './CompareLineChart';

type CompareDifferenceChartProps = {
  points: ReferenceDiffPoint[];
  /** The compared runs except the reference, in bar order. */
  series: CompareSeries[];
  /** Plot height in px, without the room for value labels. */
  height?: number;
};

const MINUS = '−';
const BAR_WIDTH = 24;
const BAR_GAP = 4;
const GROUP_PADDING = 16;
const LABEL_ROOM = 20;

function signedSeconds(value: number) {
  return value < 0 ? `${MINUS}${Math.abs(value)}` : value > 0 ? `+${value}` : '0';
}

function barFill(entry: CompareSeries) {
  return {
    background: entry.dashed
      ? `repeating-linear-gradient(135deg, ${entry.color}99 0 4px, ${entry.color}33 4px 8px)`
      : `${entry.color}B3`,
  };
}

function describePoint(point: ReferenceDiffPoint, series: CompareSeries[]) {
  const parts = point.bars.map((bar, index) => {
    const label = series[index]?.label ?? '';
    return `${label}: ${bar.seconds === null ? t('no data') : `${signedSeconds(bar.seconds)} ${t('s')}`}`;
  });
  return [point.label, ...parts].join(', ');
}

/**
 * Seconds per km faster (up) or slower (down) than the reference run, one group of bars per step or
 * lap and one bar per other run. Hand-built HTML like the other Glass charts: steps run right to left
 * (warm-up at the right edge) like the page; numbers are isolated ltr. Groups have a minimum width, so with
 * many runs the plot scrolls inside its own container instead of widening the page. A group is a
 * button: hover, focus or tap shows the exact values in the readout below the plot.
 */
export function CompareDifferenceChart({ points, series, height = 220 }: CompareDifferenceChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const values = points.flatMap((point) => point.bars.map((bar) => bar.seconds));
  const hasData = values.some((value) => value !== null);

  if (points.length === 0 || series.length === 0 || !hasData) {
    return <p className="g-small g-muted m-0">{t('Not enough pace data per step or lap to draw this chart.')}</p>;
  }

  const axis = divergingTicks(values, 4);
  const span = axis.max - axis.min;
  const zeroFromBottom = ((0 - axis.min) / span) * 100;
  const fromBottom = (value: number) => ((value - axis.min) / span) * 100;
  const groupWidth = series.length * BAR_WIDTH + (series.length - 1) * BAR_GAP + GROUP_PADDING * 2;
  const plotMinWidth = points.length * groupWidth;
  const insetStyle = { top: LABEL_ROOM, bottom: LABEL_ROOM };
  const activePoint = active !== null ? points[active] : null;

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-3" role="group" aria-label={t('Difference from the reference run per step or lap')}>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5" data-testid="difference-legend">
        {series.map((entry) => (
          <span key={entry.activityId} className="inline-flex min-w-0 items-center gap-2 t-small text-g-text-2">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={barFill(entry)} />
            <span className="truncate">{entry.label}</span>
          </span>
        ))}
      </div>

      <div className="flex min-w-0 gap-2">
        <div className="relative w-12 shrink-0" style={{ height: height + LABEL_ROOM * 2 }} aria-hidden="true">
          {axis.ticks.map((tick) => (
            <span
              key={tick}
              className={`absolute end-0 whitespace-nowrap t-caption ${tick === 0 ? 'font-semibold text-g-text' : 'g-num text-g-text-2'}`}
              style={{
                bottom: `calc(${LABEL_ROOM}px + (100% - ${LABEL_ROOM * 2}px) * ${fromBottom(tick) / 100})`,
                transform: 'translateY(50%)',
              }}
            >
              {tick === 0 ? t('Reference') : <span dir="ltr">{signedSeconds(tick)}</span>}
            </span>
          ))}
        </div>

        <div
          className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain"
          role="region"
          aria-label={t('Difference chart, scrolls sideways when there are many runs')}
          tabIndex={0}
        >
          <div className="relative flex" style={{ height: height + LABEL_ROOM * 2, minWidth: plotMinWidth }}>
            <div className="pointer-events-none absolute inset-x-0" style={{ ...insetStyle, position: 'absolute' }} aria-hidden="true">
              {axis.ticks.map((tick) => (
                <span
                  key={tick}
                  className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-white/40' : 'border-g-hair-soft'}`}
                  style={{ bottom: `${fromBottom(tick)}%` }}
                />
              ))}
            </div>
            {points.map((point, index) => (
              <button
                key={`${point.label}-${index}`}
                type="button"
                className={`relative min-w-0 flex-1 cursor-default rounded-[8px] border-0 bg-transparent p-0 outline-none hover:bg-white/[0.04] focus-visible:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-g-accent ${active === index ? 'bg-white/[0.06]' : ''}`}
                aria-label={describePoint(point, series)}
                aria-pressed={active === index}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onClick={() => setActive(index)}
              >
                <span className="absolute inset-x-0 flex items-stretch justify-center" style={{ ...insetStyle, gap: BAR_GAP }}>
                  {point.bars.map((bar, barIndex) => {
                    const entry = series[barIndex];
                    return (
                      <span key={bar.activityId} className="relative" style={{ width: BAR_WIDTH }}>
                        {bar.seconds === null || !entry ? null : (
                          <>
                            <span
                              aria-hidden="true"
                              className="absolute inset-x-0 rounded-[4px] border"
                              style={{
                                ...barFill(entry),
                                borderColor: entry.color,
                                ...(bar.seconds >= 0
                                  ? { bottom: `${zeroFromBottom}%`, height: `${Math.max((bar.seconds / span) * 100, bar.seconds === 0 ? 0 : 0.8)}%` }
                                  : { top: `${100 - zeroFromBottom}%`, height: `${Math.max((Math.abs(bar.seconds) / span) * 100, 0.8)}%` }),
                              }}
                            />
                            <span
                              aria-hidden="true"
                              className="g-num absolute inset-x-0 whitespace-nowrap text-center t-caption font-semibold leading-none text-g-text"
                              dir="ltr"
                              style={bar.seconds >= 0
                                ? { bottom: `calc(${zeroFromBottom + (bar.seconds / span) * 100}% + 3px)` }
                                : { top: `calc(${100 - zeroFromBottom + (Math.abs(bar.seconds) / span) * 100}% + 3px)` }}
                            >
                              {signedSeconds(bar.seconds)}
                            </span>
                          </>
                        )}
                      </span>
                    );
                  })}
                </span>
              </button>
            ))}
          </div>
          <div className="flex" style={{ minWidth: plotMinWidth }} aria-hidden="true">
            {points.map((point, index) => (
              <span key={`${point.label}-${index}`} className="min-w-0 flex-1 truncate px-1 text-center t-caption text-g-text-2">{point.label}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="g-tile flex min-h-[3.25rem] min-w-0 flex-col gap-1.5 px-3.5 py-2.5" aria-live="polite" data-testid="difference-readout">
        {activePoint ? (
          <>
            <span className="t-small font-semibold text-g-text">
              {activePoint.label}
              {activePoint.referencePaceSeconds !== null ? (
                <span className="font-normal text-g-muted"> · {t('Reference')} {ltr(`${formatPaceTick(activePoint.referencePaceSeconds)} ${t('/km')}`)}</span>
              ) : null}
            </span>
            <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
              {activePoint.bars.map((bar, barIndex) => {
                const entry = series[barIndex];
                if (!entry) return null;
                return (
                  <li key={bar.activityId} className="inline-flex items-center gap-2 t-small text-g-text-2">
                    <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={barFill(entry)} />
                    <span>{entry.label}</span>
                    <span className="g-num font-semibold text-g-text">
                      {bar.seconds === null ? t('no data') : ltr(`${signedSeconds(bar.seconds)} ${t('s')}`)}
                    </span>
                    {bar.paceSeconds !== null ? <span className="g-num text-g-muted">{ltr(`${formatPaceTick(bar.paceSeconds)} ${t('/km')}`)}</span> : null}
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <span className="g-small g-muted">{t('Hover or tap a step to see the exact values')}</span>
        )}
      </div>
    </figure>
  );
}

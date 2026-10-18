import { useState } from 'react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { pickLabelIndexes, toBarPercent, toPlotPercent, zeroBasedTicks, formatTickNumber } from '../../utils/chartScale';
import { formatWeekRangeCompact } from '../../utils/formatters';
import type { BarTone } from '../../utils/progressWeeks';

export type PlannedDoneWeek = {
  /** Week start, yyyy-MM-dd. */
  key: string;
  weekEnd: string;
  /** Short axis label ("20 באוק׳" or "השבוע"). */
  label: string;
  planned: number | null;
  actual: number;
  runs: number;
  isCurrent: boolean;
  tone: BarTone;
};

type PlannedDoneChartProps = {
  /** Newest first: time flows right to left, so the newest week sits at the left edge. */
  weeks: PlannedDoneWeek[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  ariaLabel: string;
  height?: number;
};

const FILL: Record<BarTone, string> = {
  good: 'color-mix(in srgb, var(--g-good) 72%, transparent)',
  partial: 'color-mix(in srgb, var(--g-partial) 78%, transparent)',
  actual: 'color-mix(in srgb, var(--g-actual) 72%, transparent)',
  current: 'color-mix(in srgb, var(--g-actual) 58%, transparent)',
};

function km(value: number) {
  return `${formatTickNumber(Math.round(value * 10) / 10)} ${t('km')}`;
}

/**
 * Planned (dashed frame) against done (milky fill) per week. The weekly sequence flows right to left like the
 * rest of the app; the km axis is a continuous scale and stays left-to-right in its own LTR box.
 * Each week is a button: hover or focus shows the readout, a tap selects the week.
 */
export function PlannedDoneChart({ weeks, selectedKey, onSelect, ariaLabel, height = 200 }: PlannedDoneChartProps) {
  const axis = zeroBasedTicks(weeks.flatMap((week) => [week.planned, week.actual]), 3);
  const grid = axis.ticks.filter((tick) => tick > 0);
  const labelled = new Set(pickLabelIndexes(weeks.length, weeks.length > 12 ? 6 : 5));
  const [hover, setHover] = useState<string | null>(null);
  const dense = weeks.length > 12;

  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2" aria-label={ariaLabel} data-testid="planned-done-chart">
      <div className="flex flex-wrap items-center gap-4 t-small text-g-text-2" aria-hidden="true">
        <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-[3px] border border-dashed border-planned bg-planned/20" />{t('Planned')}</span>
        <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-[3px]" style={{ background: FILL.good }} />{t('Done')}</span>
      </div>
      <div dir="ltr" className="relative min-w-0" style={{ height }}>
        {grid.map((value) => (
          <div key={value} className="pointer-events-none absolute inset-x-0 border-t border-g-hair-soft" style={{ bottom: `${toPlotPercent(value, axis)}%` }} aria-hidden="true">
            <span className="absolute -top-2.5 end-0 g-num t-caption text-g-text-2">{formatTickNumber(value)}</span>
          </div>
        ))}
        <ul className={cn('relative m-0 flex h-full list-none items-end border-b border-g-hair p-0 pe-7', dense ? 'gap-px sm:gap-1' : 'gap-1 sm:gap-2')}>
          {weeks.map((week, index) => {
            const range = formatWeekRangeCompact(week.key, week.weekEnd);
            const description = [
              range,
              week.planned ? `${t('Planned')} ${km(week.planned)}` : t('No planned workouts'),
              `${t('Done')} ${km(week.actual)}`,
              t('{count} runs', { count: week.runs }),
            ].join(', ');
            const open = hover === week.key;
            const edge = index === 0 ? 'start-0' : index === weeks.length - 1 ? 'end-0' : 'left-1/2 -translate-x-1/2';
            const selected = week.key === selectedKey;
            return (
              <li key={week.key} className="relative h-full min-w-0 flex-1">
                <button
                  type="button"
                  aria-label={description}
                  aria-pressed={selected}
                  onClick={() => onSelect(week.key)}
                  onMouseEnter={() => setHover(week.key)}
                  onMouseLeave={() => setHover((current) => (current === week.key ? null : current))}
                  onFocus={() => setHover(week.key)}
                  onBlur={() => setHover((current) => (current === week.key ? null : current))}
                  className={cn(
                    'relative flex h-full w-full cursor-pointer items-end justify-center rounded-t-[6px] border-0 bg-transparent p-0 outline-none transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-[var(--g-accent)]',
                    selected && 'bg-white/[0.07]',
                  )}
                >
                  <span className="relative block h-full w-full max-w-[22px]" aria-hidden="true">
                    {week.planned ? (
                      <span className="absolute inset-x-0 bottom-0 rounded-t-[4px] border border-b-0 border-dashed border-planned" style={{ height: `${toBarPercent(week.planned, axis)}%` }} />
                    ) : null}
                    <span className="absolute inset-x-0 bottom-0 rounded-t-[4px]" style={{ height: `${toBarPercent(week.actual, axis)}%`, background: FILL[week.tone] }} />
                  </span>
                </button>
                {open ? (
                  <div
                    role="tooltip"
                    className={cn('g-solid pointer-events-none absolute bottom-full z-10 mb-2 flex w-max max-w-[220px] flex-col gap-1 rounded-g-md px-3 py-2 t-caption leading-snug shadow-[var(--g-lift-solid)]', edge)}
                    dir="rtl"
                    data-testid="planned-done-readout"
                  >
                    <span className="g-num font-semibold text-g-text"><bdi>{range}</bdi>{week.isCurrent ? <span className="g-muted font-normal"> · {t('week in progress')}</span> : null}</span>
                    <span className="flex items-center justify-between gap-3 text-g-text-2"><span>{t('Planned')}</span><span className="g-num text-g-text">{week.planned ? km(week.planned) : '—'}</span></span>
                    <span className="flex items-center justify-between gap-3 text-g-text-2"><span>{t('Done')}</span><span className="g-num text-g-text">{km(week.actual)}</span></span>
                    <span className="flex items-center justify-between gap-3 text-g-text-2"><span>{t('Runs')}</span><span className="g-num text-g-text">{week.runs}</span></span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
      <div dir="ltr" className={cn('flex pe-7', dense ? 'gap-px sm:gap-1' : 'gap-1 sm:gap-2')} aria-hidden="true">
        {weeks.map((week, index) => (
          <span key={week.key} className={cn('flex min-w-0 flex-1 justify-center t-caption', week.isCurrent ? 'text-g-text' : 'text-g-text-2')}>
            <span className={cn('inline-block whitespace-nowrap', labelled.has(index) ? '' : 'invisible')}>{labelled.has(index) ? week.label : ''}</span>
          </span>
        ))}
      </div>
    </figure>
  );
}

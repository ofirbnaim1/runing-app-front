// Cumulative km of the period so far against the whole period before, day by day (old on the left).
import { t } from '../../i18n/i18n';
import type { CumulativeSeries, PeriodWindow } from '../../utils/progressPeriods';
import { currentPeriodName, dayMonth, formatKm, kmAxis, narrowWeekday, previousPeriodName, shortMonthName, weekdayName } from '../../utils/progressText';
import { addDaysToKey } from '../../utils/weeklySummary';
import { CHART_COLORS, ChartLegend, LegendItem, LineChart, ReadoutRow, ReadoutTitle, Swatch, type AxisLabel } from './ProgressCharts';
import { ProgressCard } from './ProgressCardParts';

const MONTH_DAY_LABELS = new Set([1, 5, 10, 15, 20, 25, 30]);

export function CumulativeCard({ window, series }: { window: PeriodWindow; series: CumulativeSeries }) {
  const currentName = currentPeriodName(window);
  const previousName = previousPeriodName(window);
  const { current, previous, length } = series;
  const top = Math.max(0, ...current, ...previous);
  const axis = kmAxis(top);
  const todayIndex = current.length - 1;
  const inProgress = !window.rolling && window.today < window.end;

  const xLabel = (index: number): AxisLabel => {
    const day = addDaysToKey(window.start, index);
    if (window.period === 'week') return { text: narrowWeekday(day), strong: index === todayIndex };
    if (window.period === 'month') return MONTH_DAY_LABELS.has(index + 1) ? { text: String(index + 1) } : null;
    if (!day.endsWith('-01')) return null;
    if (window.period === 'year' && Number(day.slice(5, 7)) % 2 === 0) return null;
    return { text: shortMonthName(day) };
  };

  const tooltip = (index: number) => {
    const day = addDaysToKey(window.start, index);
    const prevDay = addDaysToKey(window.prevStart, index);
    return (
      <>
        <ReadoutTitle>{window.period === 'week' ? weekdayName(day) : dayMonth(day)}</ReadoutTitle>
        {index < current.length ? (
          <ReadoutRow swatch={<Swatch color={CHART_COLORS.done} />} label={currentName} value={t('{km} km', { km: formatKm(current[index]) })} />
        ) : null}
        {index < previous.length ? (
          <ReadoutRow
            swatch={<Swatch kind="dashed" color={CHART_COLORS.prev} />}
            label={window.period === 'week' ? previousName : `${previousName} (${dayMonth(prevDay)})`}
            value={t('{km} km', { km: formatKm(previous[index]) })}
          />
        ) : null}
      </>
    );
  };

  return (
    <ProgressCard question={t('Where am I compared with the period before?')} title={t('Cumulative vs {previous}', { previous: previousName })} testId="progress-cumulative">
      <LineChart
        length={length}
        series={[
          { key: 'previous', values: previous, color: CHART_COLORS.prev, dashed: true, dots: 'last' },
          { key: 'current', values: current, color: CHART_COLORS.done, area: true, dots: 'last' },
        ]}
        domain={{ min: 0, max: axis.max, ticks: axis.ticks }}
        formatTick={formatKm}
        xLabel={xLabel}
        tooltip={tooltip}
        ariaLabel={t('Cumulative km: {current} {currentKm} km, {previous} {previousKm} km', {
          current: currentName,
          currentKm: formatKm(current[current.length - 1] ?? 0),
          previous: previousName,
          previousKm: formatKm(previous[previous.length - 1] ?? 0),
        })}
        marker={inProgress && todayIndex >= 0 && todayIndex < previous.length - 1 ? { seriesKey: 'previous', index: todayIndex, label: t('Today') } : null}
        testId="progress-cumulative-chart"
      />
      <ChartLegend>
        <LegendItem swatch={<Swatch color={CHART_COLORS.done} />}>{currentName}</LegendItem>
        <LegendItem swatch={<Swatch kind="dashed" color={CHART_COLORS.prev} />}>{previousName}</LegendItem>
      </ChartLegend>
    </ProgressCard>
  );
}

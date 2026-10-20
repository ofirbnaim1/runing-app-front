// Pace of one kind of run (easy, long, threshold) week by week, with the heart rate beside it: the same pace
// at a lower heart rate is real progress too. Faster is drawn higher.
import { useMemo, useState } from 'react';
import { t, tk, tn } from '../../i18n/i18n';
import { buildPaceTrend, paceTrendWeeks, type PaceKind, type ProgressPeriod, type ProgressRun } from '../../utils/progressPeriods';
import { formatPace, formatPaceClock } from '../../utils/formatters';
import { PACE_KIND_OPTIONS, byGender, dayMonth, formatPaceGap, paceAxis, weekRange } from '../../utils/progressText';
import { CHART_COLORS, LineChart, ReadoutRow, ReadoutTitle, type AxisLabel } from './ProgressCharts';
import { ProgressCard, ProgressLead, ProgressNote } from './ProgressCardParts';

/** Under this many seconds per km the pace counts as unchanged. */
const SAME_PACE_SECONDS = 2;
/** Up to this many beats the heart rate counts as unchanged. */
const SAME_HR_BEATS = 2;

type PaceTrendCardProps = { runs: ReadonlyArray<ProgressRun>; period: ProgressPeriod; gender: unknown; today?: Date };

export function PaceTrendCard({ runs, period, gender, today }: PaceTrendCardProps) {
  const [kind, setKind] = useState<PaceKind>('easy');
  const trend = useMemo(() => buildPaceTrend(runs, kind, paceTrendWeeks(period), today), [runs, kind, period, today]);
  const option = PACE_KIND_OPTIONS.find((item) => item.value === kind) ?? PACE_KIND_OPTIONS[0];
  const { points, gainSeconds, hrChange, spanWeeks } = trend;
  const paces = points.map((point) => point.paceSeconds).filter((pace): pace is number => pace !== null);
  const enough = paces.length >= 2 && gainSeconds !== null;

  const question = byGender(gender, {
    male: tk('Am I improving? (male)'),
    female: tk('Am I improving? (female)'),
    neutral: tk('Am I improving?'),
  });

  const chips = (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('Kind of run')}>
      {PACE_KIND_OPTIONS.map((item) => (
        <button
          key={item.value}
          type="button"
          className="g-chip g-filter-chip min-h-11 px-4 text-[15px]"
          aria-pressed={item.value === kind}
          onClick={() => setKind(item.value)}
        >
          {t(item.label)}
        </button>
      ))}
    </div>
  );

  if (!enough) {
    return (
      <ProgressCard question={question} title={t('Pace trend')} testId="progress-pace">
        {chips}
        <ProgressNote>{t('Not enough runs of this kind yet to show a trend.')}</ProgressNote>
      </ProgressCard>
    );
  }

  const gain = gainSeconds ?? 0;
  const same = Math.abs(gain) < SAME_PACE_SECONDS;
  const axis = paceAxis(paces);
  const last = points.length - 1;
  const every = Math.max(1, Math.ceil(points.length / 4));

  const xLabel = (index: number): AxisLabel => {
    if (index === last) return { text: t('This week'), strong: true };
    if ((last - index) % every !== 0 || last - index < every) return null;
    return { text: dayMonth(points[index].weekStart) };
  };

  const tooltip = (index: number) => {
    const point = points[index];
    if (!point) return null;
    return (
      <>
        <ReadoutTitle>{index === last ? t('This week') : t('Week {range}', { range: weekRange(point.weekStart) })}</ReadoutTitle>
        {point.paceSeconds !== null ? (
          <>
            <ReadoutRow label={t('Avg pace')} value={formatPace(point.paceSeconds)} />
            {point.hr !== null ? <ReadoutRow label={t('Avg HR')} value={point.hr} /> : null}
            <span>{tn(point.runs, '{count} run', '{count} runs')}</span>
          </>
        ) : (
          <span>{t('No runs of this kind')}</span>
        )}
      </>
    );
  };

  return (
    <ProgressCard question={question} title={t('Pace trend')} testId="progress-pace">
      {chips}
      <ProgressLead>
        {t(option.runs)}{' '}
        <b>
          {same
            ? t('are at about the same pace')
            : gain > 0
              ? t('are faster by {gap} per km', { gap: formatPaceGap(gain) })
              : t('are slower by {gap} per km', { gap: formatPaceGap(gain) })}
        </b>{' '}
        {same ? tn(spanWeeks, 'as {count} week ago', 'as {count} weeks ago') : tn(spanWeeks, 'than {count} week ago', 'than {count} weeks ago')}
        {hrChange === null
          ? '.'
          : Math.abs(hrChange) <= SAME_HR_BEATS
            ? `, ${t('at about the same heart rate.')}`
            : hrChange < 0
              ? `, ${tn(-hrChange, 'with a heart rate {count} beat lower.', 'with a heart rate {count} beats lower.')}`
              : `, ${tn(hrChange, 'with a heart rate {count} beat higher.', 'with a heart rate {count} beats higher.')}`}
      </ProgressLead>
      <LineChart
        length={points.length}
        series={[{ key: 'pace', values: points.map((point) => point.paceSeconds), color: CHART_COLORS.pace, area: true, dots: points.length > 26 ? 'last' : 'all' }]}
        domain={axis}
        invert
        formatTick={(value) => formatPaceClock(value)}
        xLabel={xLabel}
        tooltip={tooltip}
        ariaLabel={t('Average pace per week of {runs}', { runs: t(option.runs) })}
        endLabels={{ seriesKey: 'pace', format: (value) => formatPaceClock(value) }}
        testId="progress-pace-chart"
      />
    </ProgressCard>
  );
}

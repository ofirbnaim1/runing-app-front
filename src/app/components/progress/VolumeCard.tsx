// Km per week (or month) against the plan: planned workouts done, unplanned runs on top, the plan as a mark.
import { ltr, t, tk } from '../../i18n/i18n';
import type { VolumeModel } from '../../utils/progressPeriods';
import { kmVsPlan } from '../../utils/kmVsPlan';
import { byGender, dayMonth, formatKm, kmAxis, monthName, shortMonthName, weekRange } from '../../utils/progressText';
import { CHART_COLORS, ChartLegend, LegendItem, ReadoutRow, ReadoutTitle, Swatch, VolumeChart, type AxisLabel } from './ProgressCharts';
import { ProgressCard, ProgressCardLink, ProgressTile, TileUnit } from './ProgressCardParts';

export function VolumeCard({ model, gender }: { model: VolumeModel; gender: unknown }) {
  const { buckets, unit } = model;
  const weekly = unit === 'week';
  const top = Math.max(0, ...buckets.map((bucket) => Math.max(bucket.totalKm, bucket.plannedKm)));
  const axis = kmAxis(top);
  const last = buckets.length - 1;

  const xLabel = (index: number): AxisLabel => {
    const bucket = buckets[index];
    if (!bucket) return null;
    const every = buckets.length > 6 ? 2 : 1;
    if ((last - index) % every !== 0) return null;
    if (weekly) return bucket.isCurrent ? { text: t('This week'), strong: true } : { text: dayMonth(bucket.key) };
    return { text: shortMonthName(bucket.key), strong: bucket.isCurrent };
  };

  const tooltip = (index: number) => {
    const bucket = buckets[index];
    if (!bucket) return null;
    const title = weekly
      ? bucket.isCurrent ? t('This week (to date)') : t('Week {range}', { range: weekRange(bucket.key) })
      : bucket.isCurrent ? t('{month} (to date)', { month: monthName(bucket.key) }) : `${monthName(bucket.key)} ${bucket.key.slice(0, 4)}`;
    const percent = bucket.plannedKm > 0 ? Math.round((bucket.plannedDoneKm / bucket.plannedKm) * 100) : null;
    return (
      <>
        <ReadoutTitle>{title}</ReadoutTitle>
        {bucket.plannedKm > 0 ? (
          <ReadoutRow
            swatch={<Swatch color={CHART_COLORS.done} />}
            label={t('Done')}
            value={<>{kmVsPlan(bucket.plannedDoneKm, bucket.plannedKm, { format: formatKm })} · {ltr(`${percent}%`)}</>}
          />
        ) : bucket.plannedDoneKm > 0 ? (
          <ReadoutRow swatch={<Swatch color={CHART_COLORS.done} />} label={t('Done from the plan')} value={t('{km} km', { km: formatKm(bucket.plannedDoneKm) })} />
        ) : null}
        {bucket.unplannedKm > 0 ? (
          <ReadoutRow swatch={<Swatch kind="hatch" />} label={t('Unplanned')} value={t('{km} km', { km: formatKm(bucket.unplannedKm) })} />
        ) : null}
        {bucket.totalKm <= 0 && bucket.plannedKm <= 0 ? <span>{t('No runs')}</span> : null}
      </>
    );
  };

  const question = byGender(gender, {
    male: tk('Am I keeping to the plan? (male)'),
    female: tk('Am I keeping to the plan? (female)'),
    neutral: tk('Am I keeping to the plan?'),
  });

  return (
    <ProgressCard
      question={question}
      title={weekly ? t('Weekly volume against the plan') : t('Monthly volume against the plan')}
      sub={weekly ? t('Last {count} weeks', { count: buckets.length }) : t('Last {count} months', { count: buckets.length })}
      testId="progress-volume"
    >
      <VolumeChart
        bars={buckets}
        domainMax={axis.max}
        ticks={axis.ticks}
        formatTick={formatKm}
        xLabel={xLabel}
        tooltip={tooltip}
        ariaLabel={weekly ? t('Km per week against the plan') : t('Km per month against the plan')}
      />
      <ChartLegend>
        <LegendItem swatch={<Swatch color={CHART_COLORS.done} />}>{t('Done from the plan')}</LegendItem>
        <LegendItem swatch={<Swatch kind="hatch" />}>{t('Unplanned')}</LegendItem>
        <LegendItem swatch={<Swatch kind="outline" />}>{t('Planned')}</LegendItem>
      </ChartLegend>
      <div className="grid grid-cols-2 gap-2">
        <ProgressTile label={weekly ? t('4-week average') : t('Monthly average')} testId="progress-volume-average">
          {model.averageKm !== null ? (
            <>
              {formatKm(model.averageKm)}
              <TileUnit>{t('km')}</TileUnit>
            </>
          ) : '—'}
        </ProgressTile>
        <ProgressTile label={t('Plan adherence')} testId="progress-volume-adherence">
          {model.adherence.percent !== null ? ltr(`${model.adherence.percent}%`) : '—'}
        </ProgressTile>
      </div>
      <ProgressCardLink to="/workouts">{t('To workouts')}</ProgressCardLink>
    </ProgressCard>
  );
}

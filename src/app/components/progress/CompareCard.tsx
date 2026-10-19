// The latest run against the previous run of the same workout, rep by rep, with a link to the full comparison.
import { useEffect, useMemo, useState } from 'react';
import { toApiError } from '../../api/client';
import type { WorkoutComparisonResponseDto } from '../../api/contracts';
import { compareWorkouts } from '../../api/runcompare';
import { t, tk, tn } from '../../i18n/i18n';
import { compareHref } from '../../navigation/compareSelection';
import { resolveOwnRunName } from '../../utils/activityHeading';
import { formatPace, formatPaceClock } from '../../utils/formatters';
import { buildRepComparison, pickComparePair, type ProgressRun } from '../../utils/progressPeriods';
import { byGender, dayMonth, formatPaceGap, paceAxis } from '../../utils/progressText';
import { getRunDay } from '../../utils/weeklySummary';
import { CHART_COLORS, ChartLegend, LegendItem, LineChart, ReadoutRow, ReadoutTitle, Swatch, type AxisLabel } from './ProgressCharts';
import { ProgressCard, ProgressCardLink, ProgressLead, ProgressNote } from './ProgressCardParts';

const SAME_PACE_SECONDS = 2;
const SAME_HR_BEATS = 2;

type Load = { status: 'loading' } | { status: 'ready'; data: WorkoutComparisonResponseDto } | { status: 'error'; message: string };

export function CompareCard({ runs, athleteEmail, gender, today }: { runs: ReadonlyArray<ProgressRun>; athleteEmail: string; gender: unknown; today: string }) {
  const pair = useMemo(() => pickComparePair(runs), [runs]);
  const latestId = pair?.latest.activityId ?? '';
  const previousId = pair?.previous.activityId ?? '';
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!latestId || !previousId || !athleteEmail) return;
    let cancelled = false;
    setLoad({ status: 'loading' });
    compareWorkouts(athleteEmail, [previousId, latestId])
      .then((data) => {
        if (!cancelled) setLoad({ status: 'ready', data });
      })
      .catch((error) => {
        if (!cancelled) setLoad({ status: 'error', message: toApiError(error).message });
      });
    return () => {
      cancelled = true;
    };
  }, [athleteEmail, latestId, previousId, reloadKey]);

  const reps = useMemo(
    () => (load.status === 'ready' && latestId && previousId ? buildRepComparison(load.data, latestId, previousId) : null),
    [load, latestId, previousId],
  );

  if (!pair) {
    return (
      <ProgressCard question={t('How does it compare with last time?')} title={t('Compare runs')} testId="progress-compare">
        <ProgressNote>
          {byGender(gender, {
            male: tk('When you run the same workout twice, a comparison shows up here. (male)'),
            female: tk('When you run the same workout twice, a comparison shows up here. (female)'),
            neutral: tk('When you run the same workout twice, a comparison shows up here.'),
          })}
        </ProgressNote>
        <ProgressCardLink to="/compare">{t('To the comparison')}</ProgressCardLink>
      </ProgressCard>
    );
  }

  const latestDay = getRunDay(pair.latest);
  const previousDay = getRunDay(pair.previous);
  const latestLabel = latestDay === today ? t('Today') : latestDay ? dayMonth(latestDay) : '';
  const previousLabel = previousDay ? dayMonth(previousDay) : '';
  const name = resolveOwnRunName(pair.latest.workoutName) ?? t('Workout');
  const href = compareHref([pair.previous.activityId, pair.latest.activityId]);

  let body;
  if (load.status === 'loading') {
    body = <div className="g-glass h-[150px] animate-pulse rounded-g-md" aria-hidden="true" data-testid="progress-compare-loading" />;
  } else if (load.status === 'error') {
    body = (
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <p className="g-warn m-0 text-[15px]" role="alert">{load.message}</p>
        <button type="button" className="g-btn g-btn-sm min-h-11" onClick={() => setReloadKey((value) => value + 1)}>{t('Try again')}</button>
      </div>
    );
  } else if (!reps) {
    body = <ProgressNote>{t('These two runs have no reps or laps that line up, so open the full comparison.')}</ProgressNote>;
  } else {
    const gain = reps.gainSeconds ?? 0;
    const same = Math.abs(gain) < SAME_PACE_SECONDS;
    const hr = reps.hrChange;
    const paces = reps.points.flatMap((point) => [point.latestPace, point.previousPace]).filter((pace): pace is number => pace !== null);
    const axis = paceAxis(paces);
    const unitLabel = (index: number) => (reps.unit === 'rep' ? t('Rep {n}', { n: index + 1 }) : t('Lap {n}', { n: index + 1 }));
    const count = reps.points.length;
    // Up to 4 reps every label reads "Rep 3" (more of them collide on a phone); with more, plain numbers
    // (every few) and a legend note.
    const named = count <= 4;
    const every = named ? 1 : Math.ceil(count / 6);

    const xLabel = (index: number): AxisLabel => {
      if (named) return { text: unitLabel(index) };
      return index % every === 0 || index === count - 1 ? { text: String(index + 1) } : null;
    };

    const tooltip = (index: number) => {
      const point = reps.points[index];
      if (!point) return null;
      const diff = point.latestPace !== null && point.previousPace !== null ? point.previousPace - point.latestPace : null;
      return (
        <>
          <ReadoutTitle>{unitLabel(index)}</ReadoutTitle>
          <ReadoutRow swatch={<Swatch color={CHART_COLORS.done} />} label={latestLabel} value={formatPace(point.latestPace)} />
          <ReadoutRow swatch={<Swatch kind="dashed" color={CHART_COLORS.prev} />} label={previousLabel} value={formatPace(point.previousPace)} />
          {diff !== null && Math.abs(diff) >= 1 ? (
            <span>{diff > 0 ? t('{gap} faster', { gap: formatPaceGap(diff) }) : t('{gap} slower', { gap: formatPaceGap(diff) })}</span>
          ) : null}
        </>
      );
    };

    body = (
      <>
        <ProgressLead>
          {same ? (
            <><b>{t('About the same pace')}</b> {reps.unit === 'rep' ? t('in every rep') : t('in every lap')}</>
          ) : gain > 0 ? (
            <>
              <b>{reps.unit === 'rep' ? t('{gap} per km faster in every rep', { gap: formatPaceGap(gain) }) : t('{gap} per km faster in every lap', { gap: formatPaceGap(gain) })}</b>{' '}
              {t('on average')}
            </>
          ) : (
            <>
              <b>{reps.unit === 'rep' ? t('{gap} per km slower in every rep', { gap: formatPaceGap(gain) }) : t('{gap} per km slower in every lap', { gap: formatPaceGap(gain) })}</b>{' '}
              {t('on average')}
            </>
          )}
          {hr === null
            ? '.'
            : Math.abs(hr) <= SAME_HR_BEATS
              ? `, ${t('at about the same heart rate.')}`
              : hr < 0
                ? `, ${tn(-hr, 'with a heart rate {count} beat lower.', 'with a heart rate {count} beats lower.')}`
                : `, ${tn(hr, 'with a heart rate {count} beat higher.', 'with a heart rate {count} beats higher.')}`}
        </ProgressLead>
        <LineChart
          length={count}
          series={[
            { key: 'previous', values: reps.points.map((point) => point.previousPace), color: CHART_COLORS.prev, dashed: true, dots: 'all' },
            { key: 'latest', values: reps.points.map((point) => point.latestPace), color: CHART_COLORS.done, dots: 'all' },
          ]}
          domain={axis}
          invert
          formatTick={(value) => formatPaceClock(value)}
          xLabel={xLabel}
          tooltip={tooltip}
          ariaLabel={reps.unit === 'rep' ? t('Pace in every rep, {latest} against {previous}', { latest: latestLabel, previous: previousLabel }) : t('Pace in every lap, {latest} against {previous}', { latest: latestLabel, previous: previousLabel })}
          height={170}
          testId="progress-compare-chart"
        />
        <ChartLegend>
          <LegendItem swatch={<Swatch color={CHART_COLORS.done} />}>{latestLabel}</LegendItem>
          <LegendItem swatch={<Swatch kind="dashed" color={CHART_COLORS.prev} />}>{previousLabel}</LegendItem>
          {!named ? <span className="text-g-muted">{reps.unit === 'rep' ? t('Numbers are reps') : t('Numbers are laps')}</span> : null}
        </ChartLegend>
      </>
    );
  }

  return (
    <ProgressCard question={t('How does it compare with last time?')} title={t('Compare runs')} testId="progress-compare">
      <div className="flex min-w-0 flex-wrap items-center gap-2.5 text-[15px] text-g-text-2 lg:text-[16px]">
        <span className="min-w-0 max-w-full truncate rounded-full border border-g-hair bg-white/[.04] px-2.5 py-0.5 text-[14px] lg:text-[15px]" data-testid="progress-compare-name">{name}</span>
        <span className="g-num">{t('{latest} vs {previous}', { latest: latestLabel, previous: previousLabel })}</span>
      </div>
      {body}
      <ProgressCardLink to={href}>{t('To the full comparison')}</ProgressCardLink>
    </ProgressCard>
  );
}

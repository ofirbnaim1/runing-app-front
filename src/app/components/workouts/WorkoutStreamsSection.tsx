import { t, ltr } from '../../i18n/i18n.ts';
import { lazy, Suspense, useMemo, useState } from 'react';
import type { WorkoutStreamDto } from '../../api/contracts';
import { buildSplitRows, formatSplitTime, formatStreamPace, formatZoneRange, hasStreamContent, zoneSecondsToMinutes } from '../../utils/workoutStreams';
import { extractRouteSamples } from '../../utils/streamOverlay';
import { buildAltitudeProfile, formatGrade, splitGrades } from '../../utils/streamAnalysis';
import { buildProgressionSummary, showableSummary } from '../../utils/progressionSummary';
import type { PlanStepSpan } from '../../utils/planOverlay';
import type { StreamState } from './useWorkoutStream';
import { GlassCard, GlassEmptyState, GlassLoadingState, HrZoneBar } from '../glass';
import { WorkoutStreamCharts } from './WorkoutStreamCharts';

// MapLibre GL is big: it loads only when a run has a GPS route.
const WorkoutRouteMap = lazy(() => import('./WorkoutRouteMap'));

/** B11: route map, charts, km splits and time in zones for one run. The stream is loaded by the page (useWorkoutStream). */
export function WorkoutStreamsSection({ state, onRetry, plan, progression = false }: { state: StreamState; onRetry: () => void; plan?: PlanStepSpan[]; progression?: boolean }) {
  if (state.status === 'loading') return <GlassLoadingState label={t('Loading route and charts...')} />;
  if (state.status === 'error') {
    return (
      <GlassEmptyState
        title={t('Route and charts could not load')}
        description={state.message}
        action={<button type="button" className="g-btn" onClick={onRetry}>{t('Try again')}</button>}
      />
    );
  }
  if (!hasStreamContent(state.stream)) {
    return <GlassEmptyState title={t('No route or charts for this run')} description={t('Detailed data was not saved for this activity.')} />;
  }
  return <StreamContent stream={state.stream} plan={plan} progression={progression} />;
}

function StreamContent({ stream, plan, progression }: { stream: WorkoutStreamDto; plan?: PlanStepSpan[]; progression: boolean }) {
  const samples = useMemo(() => extractRouteSamples(stream), [stream]);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const splitRows = useMemo(() => {
    const grades = splitGrades(stream.splits, buildAltitudeProfile(stream.points));
    return buildSplitRows(stream.splits).map((row, index) => ({ ...row, grade: formatGrade(grades[index]) }));
  }, [stream.splits, stream.points]);
  const progressionSummary = useMemo(() => showableSummary(buildProgressionSummary(stream.splits, plan)), [stream.splits, plan]);
  const hasGrade = splitRows.some((row) => row.grade !== '—');
  const zoneMinutes = zoneSecondsToMinutes(stream.zoneSeconds);

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="workout-streams">
      <GlassCard as="section" aria-labelledby="route-map-heading" className="flex min-w-0 flex-col gap-3">
        <h2 id="route-map-heading" className="g-label m-0">{t('Route')}</h2>
        {samples.length > 0 ? (
          <Suspense fallback={<GlassLoadingState label={t('Loading map...')} />}>
            <WorkoutRouteMap samples={samples} scrubIndex={scrubIndex} />
          </Suspense>
        ) : (
          <p className="g-small g-muted m-0" data-testid="workout-no-gps">{t('No GPS route for this run, for example on a treadmill.')}</p>
        )}
      </GlassCard>

      <GlassCard as="section" aria-labelledby="stream-chart-heading" className="flex min-w-0 flex-col gap-3">
        <h2 id="stream-chart-heading" className="g-label m-0">{t('Pace, heart rate and elevation')}</h2>
        <WorkoutStreamCharts points={stream.points} onScrub={setScrubIndex} plan={plan} />
      </GlassCard>

      {splitRows.length > 0 ? (
        <GlassCard as="section" aria-labelledby="splits-heading" className="flex min-w-0 flex-col gap-3">
          <h2 id="splits-heading" className="g-label m-0">{t('Splits per km')}</h2>
          <div className="w-full overflow-x-auto">
            {/* The km column reads with the page; every number column is end-aligned under an end-aligned header,
                so the digits line up in both directions. */}
            <table className="w-full border-collapse" data-testid="km-splits-table">
              <thead>
                <tr className="border-b border-[var(--g-hair)] text-xs font-semibold uppercase tracking-[0.08em] text-g-muted">
                  <th className="py-2 pe-3 text-start">{t('Km')}</th>
                  <th className="py-2 ps-3 text-end">{t('Time (min:sec)')}</th>
                  <th className="py-2 ps-3 text-end">{t('Pace (min/km)')}</th>
                  <th className="py-2 ps-3 text-end">{t('HR (bpm)')}</th>
                  {hasGrade ? <th className="py-2 ps-3 text-end">{t('Grade %')}</th> : null}
                  <th className="py-2 ps-3 text-end">{t('Climb (m)')}</th>
                </tr>
              </thead>
              <tbody>
                {splitRows.map((row) => (
                  <tr key={row.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0" data-fastest={row.fastest ? 'true' : undefined}>
                    <th scope="row" className="py-3 pe-3 text-start text-sm font-semibold text-g-text">
                      <span className="inline-flex items-center gap-2">
                        {row.label}
                        {row.fastest ? <span className="g-badge g-badge-good g-badge-plain">{t('fastest')}</span> : null}
                      </span>
                    </th>
                    <td className="whitespace-nowrap py-3 ps-3 text-end text-sm tabular-nums text-g-text-2"><bdi dir="ltr">{row.time}</bdi></td>
                    <td className="whitespace-nowrap py-3 ps-3 text-end text-sm font-semibold tabular-nums text-g-text"><bdi dir="ltr">{row.pace}</bdi></td>
                    <td className="whitespace-nowrap py-3 ps-3 text-end text-sm tabular-nums text-g-text-2"><bdi dir="ltr">{row.hr}</bdi></td>
                    {hasGrade ? <td className="whitespace-nowrap py-3 ps-3 text-end text-sm tabular-nums text-g-text-2" data-testid="km-split-grade">{ltr(row.grade)}</td> : null}
                    <td className="whitespace-nowrap py-3 ps-3 text-end text-sm tabular-nums text-g-text-2"><bdi dir="ltr">{row.elevation}</bdi></td>
                  </tr>
                ))}
              </tbody>
              {progressionSummary ? (
                <tfoot>
                  <tr className="border-t border-[var(--g-hair)]" data-testid="progression-summary-row">
                    <th scope="row" className="py-3 pe-3 text-start text-sm font-semibold text-g-text">
                      {progression ? t('Average over {count} progression segments', { count: progressionSummary.segments }) : t('Average over {count} work segments', { count: progressionSummary.segments })}
                    </th>
                    <td className="whitespace-nowrap py-3 ps-3 text-end text-sm tabular-nums text-g-text-2" colSpan={hasGrade ? 3 : 2}>
                      {progressionSummary.targetSeconds != null ? <>{t('Target')} <bdi dir="ltr">{formatStreamPace(progressionSummary.targetSeconds)}</bdi></> : null}
                    </td>
                    <td className="whitespace-nowrap py-3 ps-3 text-end text-sm font-semibold tabular-nums text-g-text" colSpan={2}>
                      <bdi dir="ltr">{formatStreamPace(progressionSummary.actualSeconds)}</bdi>
                      {progressionSummary.deltaSeconds != null ? <span className="ms-2 text-g-text-2"><bdi dir="ltr">{progressionSummary.deltaSeconds <= 0 ? '−' : '+'}{formatSplitTime(Math.abs(progressionSummary.deltaSeconds))}</bdi></span> : null}
                    </td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </GlassCard>
      ) : null}

      <GlassCard as="section" aria-labelledby="zones-heading" className="flex min-w-0 flex-col gap-3">
        <h2 id="zones-heading" className="g-label m-0">{t('Time in heart-rate zones')}</h2>
        {zoneMinutes ? (
          <>
            <HrZoneBar minutes={zoneMinutes} ranges={[1, 2, 3, 4, 5].map((zone) => formatZoneRange(stream, zone))} />
          </>
        ) : (
          <p className="g-small g-muted m-0" data-testid="workout-no-zones">{t('No heart-rate data or zones for this run.')}</p>
        )}
      </GlassCard>
    </div>
  );
}

import { t } from '../../i18n/i18n.ts';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { WorkoutStreamDto } from '../../api/contracts';
import { toApiError } from '../../api/client';
import { fetchWorkoutStreams } from '../../api/runcompare';
import { buildSplitRows, formatZoneRange, hasStreamContent, zoneSecondsToMinutes } from '../../utils/workoutStreams';
import { extractRouteSamples } from '../../utils/streamOverlay';
import { extractRouteSamples } from '../../utils/streamOverlay';
import { GlassCard, GlassEmptyState, GlassLoadingState, HrZoneBar } from '../glass';
import { WorkoutStreamCharts } from './WorkoutStreamCharts';

// MapLibre GL is big: it loads only when a run has a GPS route.
const WorkoutRouteMap = lazy(() => import('./WorkoutRouteMap'));

type StreamState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; stream: WorkoutStreamDto };

/** B11: route map, charts, km splits and time in zones for one run. */
export function WorkoutStreamsSection({ athleteEmail, activityId }: { athleteEmail: string; activityId: string }) {
  const [state, setState] = useState<StreamState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    fetchWorkoutStreams(athleteEmail, activityId)
      .then((stream) => {
        if (!cancelled) setState({ status: 'ready', stream });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', message: toApiError(err).message });
      });
    return () => {
      cancelled = true;
    };
  }, [athleteEmail, activityId, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  if (state.status === 'loading') return <GlassLoadingState label={t('Loading route and charts...')} />;
  if (state.status === 'error') {
    return (
      <GlassEmptyState
        title={t('Route and charts could not load')}
        description={state.message}
        action={<button type="button" className="g-btn" onClick={retry}>{t('Try again')}</button>}
      />
    );
  }
  if (!hasStreamContent(state.stream)) {
    return <GlassEmptyState title={t('No route or charts for this run')} description={t('Detailed data was not saved for this activity.')} />;
  }
  return <StreamContent stream={state.stream} />;
}

function StreamContent({ stream }: { stream: WorkoutStreamDto }) {
  const samples = useMemo(() => extractRouteSamples(stream), [stream]);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const splitRows = useMemo(() => buildSplitRows(stream.splits), [stream.splits]);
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
        <WorkoutStreamCharts points={stream.points} onScrub={setScrubIndex} />
      </GlassCard>

      {splitRows.length > 0 ? (
        <GlassCard as="section" aria-labelledby="splits-heading" className="flex min-w-0 flex-col gap-3">
          <h2 id="splits-heading" className="g-label m-0">{t('Splits per km')}</h2>
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse" data-testid="km-splits-table">
              <thead>
                <tr className="border-b border-[var(--g-hair)] text-start text-xs font-semibold uppercase tracking-[0.08em] text-g-muted">
                  <th className="py-2 pe-2">{t('Km')}</th>
                  <th className="py-2 pe-2">{t('Time (min:sec)')}</th>
                  <th className="py-2 pe-2">{t('Pace (min/km)')}</th>
                  <th className="py-2 pe-2">{t('HR (bpm)')}</th>
                  <th className="py-2 text-end">{t('Climb (m)')}</th>
                </tr>
              </thead>
              <tbody>
                {splitRows.map((row) => (
                  <tr key={row.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0">
                    <th scope="row" className="py-3 pe-2 text-start text-sm font-semibold text-g-text">{row.label}</th>
                    <td className="whitespace-nowrap py-3 pe-2 text-sm tabular-nums text-g-text-2">{row.time}</td>
                    <td className="whitespace-nowrap py-3 pe-2 text-sm font-semibold tabular-nums text-g-text">
                      {row.pace}
                      {row.fastest ? <span className="g-small ms-2 text-g-accent-soft">{t('fastest')}</span> : null}
                    </td>
                    <td className="whitespace-nowrap py-3 pe-2 text-sm tabular-nums text-g-text-2">{row.hr}</td>
                    <td className="whitespace-nowrap py-3 text-end text-sm tabular-nums text-g-text-2">{row.elevation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      ) : null}

      <GlassCard as="section" aria-labelledby="zones-heading" className="flex min-w-0 flex-col gap-3">
        <h2 id="zones-heading" className="g-label m-0">{t('Time in heart-rate zones')}</h2>
        {zoneMinutes ? (
          <>
            <HrZoneBar minutes={zoneMinutes} />
            {stream.zones && stream.zones.length > 0 ? (
              <p className="g-small g-muted m-0">
                {[1, 2, 3, 4, 5].map((zone) => {
                  const range = formatZoneRange(stream, zone);
                  return range ? `Z${zone} ${range}` : null;
                }).filter(Boolean).join(' · ')}
              </p>
            ) : null}
          </>
        ) : (
          <p className="g-small g-muted m-0" data-testid="workout-no-zones">{t('No heart-rate data or zones for this run.')}</p>
        )}
      </GlassCard>
    </div>
  );
}

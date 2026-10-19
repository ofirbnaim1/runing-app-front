import { t, tn, ltr } from '../../i18n/i18n.ts';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { WorkoutStreamDto } from '../../api/contracts';
import { buildSplitRows, formatSplitTime, formatStreamPace, formatZoneRange, hasStreamContent, zoneSecondsToMinutes } from '../../utils/workoutStreams';
import { extractRouteSamples } from '../../utils/streamOverlay';
import { buildAltitudeProfile, formatGrade, splitGrades } from '../../utils/streamAnalysis';
import { splitCadences } from '../../utils/splitCadence';
import { buildProgressionSummary, showableSummary } from '../../utils/progressionSummary';
import type { PlanStepSpan } from '../../utils/planOverlay';
import type { StreamState } from './useWorkoutStream';
import { GlassCard, GlassEmptyState, GlassLoadingState, HrZoneBar } from '../glass';
import { WorkoutStreamCharts } from './WorkoutStreamCharts';
import { ACTIVITY_ANCHOR_EVENT, ACTIVITY_SECTION_IDS } from './activity-anchors';

// MapLibre GL is big: it loads only when a run has a GPS route.
const WorkoutRouteMap = lazy(() => import('./WorkoutRouteMap'));

/** Km rows shown before "Show all". */
export const SPLIT_PREVIEW_ROWS = 5;

/** Which anchor sections a loaded stream can fill (the page builds its anchor bar from this). */
export function describeStreamSections(state: StreamState): { analysis: boolean; splits: boolean; zones: boolean } {
  if (state.status !== 'ready' || !hasStreamContent(state.stream)) return { analysis: false, splits: false, zones: false };
  return { analysis: state.stream.points.length > 1, splits: state.stream.splits.length > 0, zones: zoneSecondsToMinutes(state.stream.zoneSeconds) !== null };
}

/**
 * B11: route map, chart, km splits and time in zones for one run. The stream is loaded by the page (useWorkoutStream).
 * `lapsSlot` is the recorded-laps table of an unplanned run; it sits ahead of the chart.
 * `splitsAsDetails`: the laps only repeat the km splits, so the splits table replaces them as "Activity detail" (ahead of the chart).
 * `hideSplits`: the review page shows the km inside its segments table instead.
 */
export function WorkoutStreamsSection({ state, onRetry, plan, progression = false, lapsSlot, splitsAsDetails = false, hideSplits = false }: { state: StreamState; onRetry: () => void; plan?: PlanStepSpan[]; progression?: boolean; lapsSlot?: ReactNode; splitsAsDetails?: boolean; hideSplits?: boolean }) {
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
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <GlassEmptyState title={t('No route or charts for this run')} description={t('Detailed data was not saved for this activity.')} />
        {lapsSlot ? <GlassCard as="section" id={ACTIVITY_SECTION_IDS.segments} className="min-w-0 scroll-mt-28">{lapsSlot}</GlassCard> : null}
      </div>
    );
  }
  return <StreamContent stream={state.stream} plan={plan} progression={progression} lapsSlot={lapsSlot} splitsAsDetails={splitsAsDetails} hideSplits={hideSplits} />;
}

function StreamContent({ stream, plan, progression, lapsSlot, splitsAsDetails, hideSplits }: { stream: WorkoutStreamDto; plan?: PlanStepSpan[]; progression: boolean; lapsSlot?: ReactNode; splitsAsDetails: boolean; hideSplits: boolean }) {
  const samples = useMemo(() => extractRouteSamples(stream), [stream]);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const [showAllSplits, setShowAllSplits] = useState(false);
  const [zonesOpen, setZonesOpen] = useState(false);
  const splitRows = useMemo(() => {
    const grades = splitGrades(stream.splits, buildAltitudeProfile(stream.points));
    const cadences = splitCadences(stream.splits, stream.points);
    return buildSplitRows(stream.splits).map((row, index) => ({ ...row, grade: formatGrade(grades[index]), cadence: cadences[index] != null ? String(cadences[index]) : '—' }));
  }, [stream.splits, stream.points]);
  const progressionSummary = useMemo(() => showableSummary(buildProgressionSummary(stream.splits, plan)), [stream.splits, plan]);
  const hasGrade = splitRows.some((row) => row.grade !== '—');
  const hasCadence = splitRows.some((row) => row.cadence !== '—');
  const zoneMinutes = zoneSecondsToMinutes(stream.zoneSeconds);
  const visibleRows = showAllSplits ? splitRows : splitRows.slice(0, SPLIT_PREVIEW_ROWS);

  // The anchor bar asks for a section by id; the folded zones card opens when it is the target.
  useEffect(() => {
    const onAnchor = (event: Event) => {
      if ((event as CustomEvent<string>).detail === ACTIVITY_SECTION_IDS.zones) setZonesOpen(true);
    };
    window.addEventListener(ACTIVITY_ANCHOR_EVENT, onAnchor);
    return () => window.removeEventListener(ACTIVITY_ANCHOR_EVENT, onAnchor);
  }, []);

  const labelCols = 1 + (hasCadence ? 1 : 0) + (hasGrade ? 1 : 0) + 1; // after km: pace, hr, optional cadence/grade, climb (time hides on phones)
  const targetSpan = Math.max(1, Math.floor(labelCols / 2));
  const th = 'py-2 pe-2 text-start align-bottom';
  const td = 'whitespace-nowrap py-3 pe-2 text-start tabular-nums text-g-text-2 t-cell';

  const splitsCard = splitRows.length > 0 && !hideSplits ? (
      <GlassCard as="section" id={splitsAsDetails ? ACTIVITY_SECTION_IDS.segments : undefined} aria-labelledby="splits-heading" className="flex min-w-0 scroll-mt-28 flex-col gap-3">
        {splitRows.length > 0 ? (
          <>
            <h2 id="splits-heading" className="g-label m-0">{splitsAsDetails ? t('Activity detail') : t('Splits per km')}</h2>
            <div className="w-full overflow-x-auto">
              {/* Every column starts at the same edge (text-align: start) with tabular digits, so numbers line up row under row. */}
              <table className="w-full table-fixed border-collapse" data-testid="km-splits-table">
                <thead>
                  <tr className="border-b border-[var(--g-hair)] t-caption font-semibold text-g-muted">
                    <th className={`${th} w-[26%] sm:w-[18%]`}>{t('Km')}</th>
                    <th className={`${th} hidden sm:table-cell`}>{t('Time (min:sec)')}</th>
                    <th className={th}>{t('Pace')}</th>
                    <th className={th}>{t('HR')}</th>
                    {hasCadence ? <th className={th}>{t('Cadence')}</th> : null}
                    {hasGrade ? <th className={th}>{t('Grade %')}</th> : null}
                    <th className={th}>{t('Climb (m)')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <tr key={row.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0" data-fastest={row.fastest ? 'true' : undefined}>
                      <th scope="row" className="py-3 pe-2 text-start t-cell font-semibold tabular-nums text-g-text">
                        <span className="inline-flex flex-wrap items-center gap-x-2">
                          {row.label}
                          {row.fastest ? <><span aria-hidden="true" className="g-dot" style={{ background: "var(--g-good-soft)" }} title={t("fastest")} /><span className="sr-only">{t('fastest')}</span></> : null}
                        </span>
                      </th>
                      <td className={`${td} hidden sm:table-cell`}><bdi dir="ltr">{row.time}</bdi></td>
                      <td className={`${td} font-semibold !text-g-text`}><bdi dir="ltr">{row.pace}</bdi></td>
                      <td className={td}><bdi dir="ltr">{row.hr}</bdi></td>
                      {hasCadence ? <td className={td}><bdi dir="ltr">{row.cadence}</bdi></td> : null}
                      {hasGrade ? <td className={td} data-testid="km-split-grade">{ltr(row.grade)}</td> : null}
                      <td className={td}><bdi dir="ltr">{row.elevation}</bdi></td>
                    </tr>
                  ))}
                </tbody>
                {progressionSummary ? (
                  <tfoot>
                    <tr className="border-t border-[var(--g-hair)]" data-testid="progression-summary-row">
                      <th scope="row" className="py-3 pe-2 text-start t-cell font-semibold text-g-text">
                        {progression ? tn(progressionSummary.segments, 'Average over {count} progression segment', 'Average over {count} progression segments') : tn(progressionSummary.segments, 'Average over {count} work segment', 'Average over {count} work segments')}
                      </th>
                      <td className={td} colSpan={targetSpan}>
                        {progressionSummary.targetSeconds != null ? <>{t('Target')} <bdi dir="ltr">{formatStreamPace(progressionSummary.targetSeconds)}</bdi></> : null}
                      </td>
                      <td className={`${td} font-semibold !text-g-text`} colSpan={Math.max(1, labelCols - targetSpan)}>
                        <bdi dir="ltr">{formatStreamPace(progressionSummary.actualSeconds)}</bdi>
                        {progressionSummary.deltaSeconds != null ? <span className="ms-2 text-g-text-2"><bdi dir="ltr">{progressionSummary.deltaSeconds <= 0 ? '−' : '+'}{formatSplitTime(Math.abs(progressionSummary.deltaSeconds))}</bdi></span> : null}
                      </td>
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
            {splitRows.length > SPLIT_PREVIEW_ROWS ? (
              <button type="button" className="g-btn g-btn-sm self-start" aria-expanded={showAllSplits} onClick={() => setShowAllSplits((value) => !value)} data-testid="km-splits-toggle">
                {showAllSplits ? t('Show less') : t('Show all {count}', { count: splitRows.length })}
              </button>
            ) : null}
          </>
        ) : null}
      </GlassCard>
    ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="workout-streams">
      {lapsSlot ? <GlassCard as="section" id={ACTIVITY_SECTION_IDS.segments} className="flex min-w-0 scroll-mt-28 flex-col gap-3">{lapsSlot}</GlassCard> : null}

      {splitsAsDetails ? splitsCard : null}

      <GlassCard as="section" id={ACTIVITY_SECTION_IDS.analysis} aria-labelledby="stream-chart-heading" className="flex min-w-0 scroll-mt-28 flex-col gap-3">
        <h2 id="stream-chart-heading" className="g-label m-0">{t('Pace, heart rate and elevation')}</h2>
        {samples.length > 0 ? (
          <div className="g-activity-map min-w-0">
            <Suspense fallback={<GlassLoadingState label={t('Loading map...')} />}>
              <WorkoutRouteMap samples={samples} scrubIndex={scrubIndex} />
            </Suspense>
          </div>
        ) : (
          <p className="g-small g-muted m-0" data-testid="workout-no-gps">{t('No GPS route for this run, for example on a treadmill.')}</p>
        )}
        <WorkoutStreamCharts points={stream.points} onScrub={setScrubIndex} plan={plan} />
      </GlassCard>

      {splitsAsDetails ? null : splitsCard}

      <GlassCard as="section" id={ACTIVITY_SECTION_IDS.zones} aria-labelledby="zones-heading" className="flex min-w-0 scroll-mt-28 flex-col gap-3">
        {zoneMinutes ? (
          <>
            <h2 id="zones-heading" className="m-0">
              <button
                type="button"
                className="flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-start text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]"
                aria-expanded={zonesOpen}
                aria-controls="zones-body"
                onClick={() => setZonesOpen((value) => !value)}
                data-testid="hr-zones-toggle"
              >
                <span className="g-label">{t('Time in heart-rate zones')}</span>
                <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-g-muted transition-transform ${zonesOpen ? 'rotate-180' : ''}`} />
              </button>
            </h2>
            <div id="zones-body" hidden={!zonesOpen}>
              <HrZoneBar minutes={zoneMinutes} ranges={[1, 2, 3, 4, 5].map((zone) => formatZoneRange(stream, zone))} />
            </div>
          </>
        ) : (
          <>
            <h2 id="zones-heading" className="g-label m-0">{t('Time in heart-rate zones')}</h2>
            <p className="g-small g-muted m-0" data-testid="workout-no-zones">{t('No heart-rate data or zones for this run.')}</p>
          </>
        )}
      </GlassCard>
    </div>
  );
}

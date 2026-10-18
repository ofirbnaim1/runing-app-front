import { useEffect, useMemo, useRef, useState } from 'react';
import { markCoachWorkoutSeen } from '../api/coach';
import { useLocation, useNavigate, useParams } from 'react-router';
import { CalendarDays, GitCompareArrows } from 'lucide-react';
import type { WorkoutComplianceStepDto, WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import { GlassCard, GlassEmptyState, GlassLoadingState, StatusBadge } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { compareHref } from '../navigation/compareSelection.ts';
import { ShareRunButton } from '../components/share/ShareComposer';
import { parseIntervalPattern } from '../utils/intervalPattern';
import { inferWorkoutTypeFromName } from '../components/planning/workout-code';
import { WorkoutStreamsSection } from '../components/workouts/WorkoutStreamsSection';
import { PaceByStepChart } from '../components/workouts/PaceByStepChart';
import { PlannedVsActualCard } from '../components/workouts/PlannedVsActualCard';
import { useWorkoutStream } from '../components/workouts/useWorkoutStream';
import { buildAltitudeProfile, formatGrade, lapGrades } from '../utils/streamAnalysis';
import { buildPlanSpans } from '../utils/planOverlay';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { AthleteFeedbackCard, AthleteFeedbackReadOnlyCard, FEEDBACK_CARD_ID } from '../components/workouts/AthleteFeedback';
import { useSession } from '../session-provider';
import { formatAppDate, formatDistance, formatDistanceValue as formatKm, formatDuration, formatDurationText, formatPace, formatPaceText } from '../utils/formatters';
import { AVG_PACE_LABEL, formatAvgPace } from '../utils/paceMetrics';

import { canEditFeedback } from '../utils/athleteFeedback';
import {
  buildComplianceSummaryView,
  buildPaceChart,
  buildPaceChartInputs,
  describeActivityMatchSource,
  getStatusBadgeDetail,
  indexComplianceSteps,
} from '../utils/workoutCompliance';
import { normalizeWorkoutStepType, summarizeSupportingPhases } from '../utils/workoutDetailsPresentation';
import { getTimeLocale, ltr, t, tk } from '../i18n/i18n.ts';

const NO_PLANNED_STEPS_MESSAGE = tk('This workout does not contain planned steps.');

function formatDistanceValue(value: number) {
  return Number.isFinite(value) && value > 0 ? formatDistance(value) : '—';
}

function formatWorkoutLapDuration(lap: WorkoutLapDto) {
  if (lap.timeSeconds > 0) return formatDuration(lap.timeSeconds);
  const source = lap.time?.trim() || '';
  return source && source !== '00:00' && source !== '00:00:00' ? formatDurationText(source) : '—';
}

function formatLapPace(lap: WorkoutLapDto) {
  if (lap.avgPace?.trim()) return formatPaceText(lap.avgPace);
  return formatPace(lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : null);
}

function isMeaningfulWorkoutStepGroup(group: WorkoutStepGroupDto) {
  return Boolean(group.hasActualData || group.plannedDistanceKm > 0 || group.plannedTimeSeconds > 0 || group.plannedNotes?.trim() || group.plannedPrimaryDisplay?.trim() || group.plannedPaceDisplay?.trim());
}

type LapGradeMap = ReadonlyMap<number, number | null>;

/** Grade % column cell; the column only exists when the stream gave at least one grade. */
function hasAnyLapGrade(grades: LapGradeMap | undefined, laps: ReadonlyArray<WorkoutLapDto>) {
  return Boolean(grades && laps.some((lap) => grades.get(lap.lapIndex) != null));
}

function LapDetails({ group, grades }: { group: WorkoutStepGroupDto; grades?: LapGradeMap }) {
  const showGrade = hasAnyLapGrade(grades, group.actualLaps);
  return (
    <div className="g-table-scroll">
      <table className="g-table w-full min-w-[34rem] table-fixed text-xs sm:text-sm" aria-label={t('Laps for {type}, step {number}', { type: t(normalizeWorkoutStepType(group.intensity)), number: group.stepIndex + 1 })}>
        <thead><tr><th className="w-12">{t('Lap')}</th><th>{t('Duration')}</th><th>{t('Distance')}</th><th>{t('Pace')}</th>{showGrade ? <th>{t('Grade %')}</th> : null}<th className="text-end">{t('HR')}</th></tr></thead>
        <tbody>{group.actualLaps.map((lap) => <tr key={`lap-${group.stepIndex}-${lap.lapIndex}`}><td className="g-num">{lap.lapIndex + 1}</td><td className="g-num g-sub">{formatWorkoutLapDuration(lap)}</td><td className="g-num g-sub">{formatDistanceValue(lap.distanceKm)}</td><td className="g-num">{formatLapPace(lap)}</td>{showGrade ? <td className="g-num g-sub" data-testid={`lap-grade-${lap.lapIndex}`}>{ltr(formatGrade(grades?.get(lap.lapIndex)))}</td> : null}<td className="g-num g-sub text-end">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function formatStartTime(startTimeUtc: string | null | undefined) {
  if (!startTimeUtc) return '';
  const parsed = new Date(startTimeUtc);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleTimeString(getTimeLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** Garmin sends the sport as an upper-case code ("RUNNING"); show a localized label for the common ones. */
function sportLabel(sport: string | null | undefined) {
  const key = (sport ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (key === 'running' || key === 'run') return t('Running');
  if (key === 'trail running') return t('Trail running');
  return sport ?? '';
}

export function WorkoutDetails() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { athleteEmail: sessionAthleteEmail, authContext } = useSession();
  const routeState = location.state as { athleteEmail?: string | null; workoutTitle?: string | null; comparisonAvailable?: boolean; plannedWorkoutKey?: string | null; focusPlannedVsActual?: boolean; focusFeedback?: boolean } | null;
  const athleteEmail = routeState?.athleteEmail?.trim() || sessionAthleteEmail;
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  // Only the athlete who ran gives feedback (athletes only ever load their own runs); coaches read it.
  const canGiveFeedback = canEditFeedback(authContext?.role);
  const backFallback = isAthlete ? { to: '/workouts', label: t('Workouts') } : { to: '/planning/athlete-view', label: t('Athlete') };
  const [workout, setWorkout] = useState<WorkoutDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const plannedVsActualRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setWorkout(null);
    setError('');
    if (!athleteEmail || !id) { setLoading(false); return; }
    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        const next = await fetchWorkoutDetails(athleteEmail, id);
        if (!cancelled) setWorkout(next);
      } catch (err) {
        if (!cancelled) setError(toApiError(err).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [athleteEmail, id]);

  // A coach opening a run clears its "not seen" dot on the training day (idempotent, best-effort).
  useEffect(() => {
    if (isAthlete || !athleteEmail || !id || !routeState?.athleteEmail) return;
    markCoachWorkoutSeen({ athleteEmail, kind: 'activity', id }).catch(() => undefined);
  }, [isAthlete, athleteEmail, id, routeState?.athleteEmail]);

  const comparisonMode = workout?.plannedVsActual.mode ?? 'actual_only';
  const isLegacyFallback = comparisonMode === 'legacy_fallback';
  const isPlannedOnly = comparisonMode === 'planned_only';
  const isActualOnly = comparisonMode === 'actual_only';
  const meaningfulStepGroups = useMemo(() => (workout?.plannedVsActual.groups ?? []).filter(isMeaningfulWorkoutStepGroup), [workout]);
  const supportingPhases = useMemo(() => summarizeSupportingPhases(meaningfulStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) !== 'Run')), [meaningfulStepGroups]);
  const complianceView = useMemo(() => buildComplianceSummaryView(workout?.compliance), [workout]);
  const complianceSteps = useMemo(() => indexComplianceSteps(workout?.compliance?.steps), [workout]);
  const fartlekTitle = routeState?.workoutTitle?.trim() || workout?.displayTitle || workout?.workoutName || '';
  // Fartlek: the chart shows every work and rest segment (10×1′/1′ = 10 + 10).
  const isFartlek = inferWorkoutTypeFromName(fartlekTitle) === 'fartlek' || parseIntervalPattern(fartlekTitle) != null;
  const paceChart = useMemo(() => (isActualOnly ? null : buildPaceChart(buildPaceChartInputs(meaningfulStepGroups, complianceSteps, { includeActual: !isPlannedOnly && !isLegacyFallback, includeRecovery: isFartlek }))), [complianceSteps, isActualOnly, isFartlek, isLegacyFallback, isPlannedOnly, meaningfulStepGroups]);
  const { state: streamState, retry: retryStream } = useWorkoutStream(athleteEmail, id);
  // Lap grade % interpolates the stream altitude at the cumulative lap boundaries (empty without a stream).
  const lapGradeMap = useMemo(() => (streamState.status === 'ready' && workout ? lapGrades(workout.laps, buildAltitudeProfile(streamState.stream.points)) : undefined), [streamState, workout]);
  // Planned steps placed on the run by lap boundaries, for the stream chart's plan overlay.
  const planSpans = useMemo(() => {
    if (!workout || isActualOnly || isPlannedOnly || isLegacyFallback) return undefined;
    const inputs = buildPaceChartInputs(meaningfulStepGroups, complianceSteps, { includeActual: true });
    return buildPlanSpans(workout.laps, meaningfulStepGroups, inputs);
  }, [workout, isActualOnly, isPlannedOnly, isLegacyFallback, meaningfulStepGroups, complianceSteps]);
  const displayWorkoutTitle = routeState?.workoutTitle?.trim() || workout?.displayTitle || workout?.workoutName || '';

  useEffect(() => {
    if (!workout || !plannedVsActualRef.current) return;
    if (routeState?.focusPlannedVsActual || location.hash === '#planned-vs-actual') plannedVsActualRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, location.state, routeState?.focusPlannedVsActual, workout]);
  // The Home prompt opens the run with focusFeedback; keyed on the run so a save does not scroll again.
  useEffect(() => {
    if (!workout?.activityId) return;
    if (routeState?.focusFeedback || location.hash === `#${FEEDBACK_CARD_ID}`) document.getElementById(FEEDBACK_CARD_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, routeState?.focusFeedback, workout?.activityId]);

  const backNavigation = <PageBackNavigation fallback={backFallback} allowedOrigins={[{ to: '/', label: t('Home') }, { to: '/calendar', label: t('Calendar') }, { to: '/week', label: t('My week') }, { to: '/planning/athlete-view', label: t('Athlete') }, { to: '/planning/assignments', label: t('Scheduled workouts') }]} className="self-start" />;

  if (!athleteEmail) return <div className="app-screen flex flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={t('Missing athlete context.')} className="mx-auto w-full max-w-md" /></div>;
  if (loading) return <GlassLoadingState label={t('Loading workout...')} />;
  if (error || !workout) return <div className="app-screen flex flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={error || t('Workout not found')} className="mx-auto w-full max-w-md" /></div>;

  const executionStatus = readExecutionStatus(workout);
  const matchSourceLabel = describeActivityMatchSource(workout.activityMatchSource);
  const startTime = formatStartTime(workout.startTimeUtc);
  const progressTone = executionStatus === 'partial' ? 'partial' : 'actual';
  const canCompare = Boolean(workout.activityId);

  return (
    <main className="app-screen min-w-0 overflow-x-hidden px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pb-2 lg:pt-0" data-testid="workout-details-v2">
      <div className="app-content mx-auto flex w-full max-w-[1520px] flex-col gap-4 lg:gap-5">
        {backNavigation}
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="g-h1 m-0 break-words">{displayWorkoutTitle}</h1>
              {executionStatus ? <StatusBadge status={executionStatus} label={getStatusBadgeDetail(executionStatus, workout.compliance)} /> : null}
            </div>
            <div className="g-small g-sub flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 text-g-muted" />{formatAppDate(workout.localDate || workout.activityDate || workout.date)}{startTime ? ` · ${startTime}` : ''}</span><span aria-hidden="true" className="g-dot h-1 w-1" /><span>{sportLabel(workout.sport)}</span>{matchSourceLabel ? <><span aria-hidden="true" className="g-dot h-1 w-1" /><span>{matchSourceLabel}</span></> : null}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <ShareRunButton workout={workout} athleteEmail={athleteEmail} title={displayWorkoutTitle} dateText={formatAppDate(workout.localDate || workout.activityDate || workout.date)} />
          {canCompare ? (
            <button type="button" className="g-btn g-btn-sm" onClick={() => navigate(compareHref([workout.activityId]))}>
              <GitCompareArrows aria-hidden="true" />
              {t('Add to compare')}
            </button>
          ) : null}
          </div>
        </header>

        {isActualOnly ? (
          <section id="planned-vs-actual" ref={plannedVsActualRef} className="g-glass g-card g-pad-md min-w-0" aria-labelledby="recorded-laps-heading" data-testid="activity-detail-section">
            <p className="g-label m-0">{t('Activity detail')}</p>
            <h2 id="recorded-laps-heading" className="sr-only">{t('Recorded laps')}</h2>
            <RecordedLaps workout={workout} grades={lapGradeMap} />
          </section>
        ) : meaningfulStepGroups.length > 0 ? (
          <div className={`grid min-w-0 grid-cols-1 gap-4 ${paceChart ? 'xl:grid-cols-2' : ''}`}>
            <PlannedVsActualCard
              sectionRef={plannedVsActualRef}
              workout={workout}
              groups={meaningfulStepGroups}
              complianceSteps={complianceSteps}
              complianceView={complianceView}
              title={displayWorkoutTitle}
              dateText={formatAppDate(workout.localDate || workout.activityDate || workout.date)}
              tone={progressTone}
              mode={isPlannedOnly ? 'planned_only' : isLegacyFallback ? 'legacy_fallback' : 'full'}
              renderStepLaps={(stepIndex) => {
                const group = meaningfulStepGroups.find((candidate) => candidate.stepIndex === stepIndex);
                return group && group.actualLaps.length > 0 ? <LapDetails group={group} grades={lapGradeMap} /> : null;
              }}
            />
            {paceChart ? (
              <GlassCard as="section" aria-labelledby="pace-chart-heading" className="flex min-w-0 flex-col gap-4">
                <h2 id="pace-chart-heading" className="g-label m-0">{t('Pace by step · planned target vs actual')}</h2>
                <PaceByStepChart chart={paceChart} />
              </GlassCard>
            ) : null}
          </div>
        ) : (
          <section ref={plannedVsActualRef} id="planned-vs-actual" className="g-glass g-card g-pad-md min-w-0"><p className="g-small g-muted m-0">{t(NO_PLANNED_STEPS_MESSAGE)}</p></section>
        )}
        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="workout-summary-metrics">
          <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Distance')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{formatKm(workout.totalDistanceKm)}<span className="g-unit"> {t('km')}</span></dd>{complianceView?.plannedDistanceKm ? <dd className="m-0 g-small g-muted">{t('plan {km} km', { km: formatKm(complianceView.plannedDistanceKm) })}</dd> : null}</div>
          <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Duration')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{formatDuration(workout.totalTimeSeconds)}</dd></div>
          <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t(AVG_PACE_LABEL)}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{formatAvgPace(workout.avgPace)}</dd></div>
          {workout.avgHr > 0 ? <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Avg HR')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{Math.round(workout.avgHr)}<span className="g-unit"> {t('bpm')}</span></dd></div> : null}
          {complianceView?.stepsHitLabel ? <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Steps hit')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{complianceView.stepsHit}<span className="g-unit">/{complianceView.stepsTotal}</span></dd>{complianceView.missedSteps > 0 ? <dd className="m-0 g-small text-partial">{tn(complianceView.missedSteps, '{count} step missed', '{count} steps missed')}</dd> : complianceView.stepsCompletedLabel ? <dd className="m-0 g-small g-muted">{t('{count} steps completed', { count: complianceView.stepsCompletedLabel })}</dd> : null}</div> : null}
        </dl>

        {canGiveFeedback ? (
          <AthleteFeedbackCard
            activityId={workout.activityId}
            feedback={workout.athleteFeedback}
            onSaved={(saved) => setWorkout((current) => (current ? { ...current, athleteFeedback: saved } : current))}
          />
        ) : (
          <AthleteFeedbackReadOnlyCard feedback={workout.athleteFeedback} />
        )}

        <WorkoutThreadSection kind="activity" id={workout.activityId} athleteEmail={athleteEmail} />

        {id ? <WorkoutStreamsSection state={streamState} onRetry={retryStream} plan={planSpans} progression={inferWorkoutTypeFromName(displayWorkoutTitle) === 'progression'} /> : null}

        {!isActualOnly && supportingPhases.length > 0 ? (
          <GlassCard as="section" aria-labelledby="supporting-phases-heading" data-testid="supporting-phases-summary">
            <h2 id="supporting-phases-heading" className="g-label m-0">{t('Warm-up, rests and cool-down')}</h2>
            <table className="mt-3 w-full table-fixed border-collapse" data-testid="supporting-phases-table">
              <thead><tr className="border-b border-[var(--g-hair)] text-start text-xs font-semibold uppercase tracking-[0.08em] text-g-muted"><th className="w-[28%] py-2 pe-2">{t('Part')}</th><th className="py-2 pe-2">{t('Distance')}</th><th className="py-2 pe-2">{t('Duration')}</th><th className="py-2 text-end">{t('Avg pace')}</th></tr></thead>
              <tbody>{supportingPhases.map((phase) => <tr key={phase.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0" data-testid={`supporting-phase-${phase.key}`}><th scope="row" className="py-3 pe-2 text-start text-sm font-semibold text-g-text sm:text-base">{phase.label}</th><td className="whitespace-nowrap py-3 pe-2 text-sm tabular-nums text-g-text-2 sm:text-base">{phase.distanceKm ? formatDistanceValue(phase.distanceKm) : '—'}</td><td className="whitespace-nowrap py-3 pe-2 text-sm tabular-nums text-g-text-2 sm:text-base">{phase.timeSeconds ? formatDuration(phase.timeSeconds) : '—'}</td><td className="whitespace-nowrap py-3 text-end text-sm font-semibold tabular-nums text-g-text sm:text-base">{formatPace(phase.avgPaceSeconds)}</td></tr>)}</tbody>
            </table>
          </GlassCard>
        ) : null}
      </div>
    </main>
  );
}

function RecordedLaps({ workout, grades }: { workout: WorkoutDetailsDto; grades?: LapGradeMap }) {
  const showGrade = hasAnyLapGrade(grades, workout.laps);
  if (workout.laps.length === 0) return <p className="g-small g-muted mt-7">{t('No recorded laps are available for this Garmin run.')}</p>;
  return <div className="g-table-scroll mt-5" data-testid="recorded-laps-scroll"><table className="g-table min-w-[36rem]" data-testid="recorded-laps-table"><thead><tr><th>{t('Lap')}</th><th>{t('Distance')}</th><th>{t('Duration')}</th><th>{t('Pace')}</th>{showGrade ? <th>{t('Grade %')}</th> : null}<th className="text-end">{t('HR')}</th></tr></thead><tbody>{workout.laps.map((lap) => <tr key={`actual-lap-${lap.lapIndex}`}><td className="g-num">{lap.lapIndex + 1}</td><td className="g-num g-sub">{formatDistanceValue(lap.distanceKm)}</td><td className="g-num g-sub">{formatWorkoutLapDuration(lap)}</td><td className="g-num font-semibold">{formatLapPace(lap)}</td>{showGrade ? <td className="g-num g-sub" data-testid={`lap-grade-${lap.lapIndex}`}>{ltr(formatGrade(grades?.get(lap.lapIndex)))}</td> : null}<td className="g-num g-sub text-end">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody></table></div>;
}

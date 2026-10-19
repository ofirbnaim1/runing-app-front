import { useEffect, useMemo, useRef, useState } from 'react';
import { markCoachWorkoutSeen, setCoachWorkoutReviewed } from '../api/coach';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { getPlanningAthletes } from '../api/coach';
import { getPlanningSession } from '../planning-session';
import type { Athlete } from '../api/planning-contracts';
import { CalendarDays, CheckCircle2, GitCompareArrows, Info } from 'lucide-react';
import type { WorkoutComplianceStepDto, WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import { GlassAvatar, GlassCard, GlassEmptyState, GlassLoadingState, PageHeader, StatusBadge, ToneBadge } from '../components/glass';
import { WorkoutReviewLayout } from '../components/workouts/review/WorkoutReviewLayout';
import { COACH_TODAY_ORIGIN } from '../navigation/backNavigation';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { compareHref } from '../navigation/compareSelection.ts';
import { ShareRunButton } from '../components/share/ShareComposer';
import { parseIntervalPattern } from '../utils/intervalPattern';
import { inferWorkoutTypeFromName } from '../components/planning/workout-code';
import { describeStreamSections, WorkoutStreamsSection } from '../components/workouts/WorkoutStreamsSection';
import { ActivityAnchorBar, type ActivityAnchor } from '../components/workouts/ActivityAnchorBar';
import { ACTIVITY_SECTION_IDS } from '../components/workouts/activity-anchors';
import { lapsDuplicateKmSplits } from '../utils/lapsDuplicateSplits';
import { buildActivityHeading } from '../utils/activityHeading';
import { PlannedVsActualCard } from '../components/workouts/PlannedVsActualCard';
import { useWorkoutStream } from '../components/workouts/useWorkoutStream';
import { buildAltitudeProfile, formatGrade, lapGrades } from '../utils/streamAnalysis';
import { buildPlanSpans } from '../utils/planOverlay';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { AthleteFeedbackChip, AthleteFeedbackReadOnlyCard, FEEDBACK_CARD_ID } from '../components/workouts/AthleteFeedback';
import { useSession } from '../session-provider';
import { formatAppDate, formatDistance, formatDistanceValue as formatKm, formatDuration, formatDurationText, formatPace, formatPaceText } from '../utils/formatters';
import { AVG_PACE_LABEL, formatAvgPace } from '../utils/paceMetrics';

import { canEditFeedback } from '../utils/athleteFeedback';
import {
  buildComplianceSummaryView,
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
  if (key === 'running' || key === 'run') return ''; // every run here is a run: no sport word next to the title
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
  const [unreadMessages, setUnreadMessages] = useState(0);
  // When a coach marked the run as reviewed (null = not yet); the coach toggles it from the header.
  const [reviewedAt, setReviewedAt] = useState<string | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  useEffect(() => { setReviewedAt(workout?.coachReviewedAtUtc ?? null); }, [workout?.coachReviewedAtUtc]);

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
  const { state: streamState, retry: retryStream } = useWorkoutStream(athleteEmail, id);
  // Lap grade % interpolates the stream altitude at the cumulative lap boundaries (empty without a stream).
  const lapGradeMap = useMemo(() => (streamState.status === 'ready' && workout ? lapGrades(workout.laps, buildAltitudeProfile(streamState.stream.points)) : undefined), [streamState, workout]);
  // Planned steps placed on the run by lap boundaries, for the stream chart's plan overlay.
  const planSpans = useMemo(() => {
    if (!workout || isActualOnly || isPlannedOnly || isLegacyFallback) return undefined;
    const inputs = buildPaceChartInputs(meaningfulStepGroups, complianceSteps, { includeActual: true });
    return buildPlanSpans(workout.laps, meaningfulStepGroups, inputs);
  }, [workout, isActualOnly, isPlannedOnly, isLegacyFallback, meaningfulStepGroups, complianceSteps]);
  // Coach view only: whose run this is (the athlete list is matched by e-mail; the e-mail itself is the fallback).
  const [coachAthlete, setCoachAthlete] = useState<Athlete | null>(null);
  useEffect(() => {
    setCoachAthlete(null);
    const clubId = getPlanningSession().clubId;
    if (isAthlete || !athleteEmail || !clubId) return;
    let cancelled = false;
    getPlanningAthletes(clubId)
      .then((res) => { if (!cancelled) setCoachAthlete(res.items.find((a) => a.email?.trim().toLowerCase() === athleteEmail.trim().toLowerCase()) ?? null); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [isAthlete, athleteEmail]);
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

  const backNavigation = <PageBackNavigation fallback={backFallback} allowedOrigins={[COACH_TODAY_ORIGIN, { to: '/', label: t('Home') }, { to: '/workouts', label: t('Workouts') }, { to: '/calendar', label: t('Calendar') }, { to: '/week', label: t('My week') }, { to: '/planning/athlete-view', label: t('Athlete') }, { to: '/planning/assignments', label: t('Calendar') }]} className="self-start" />;

  if (!athleteEmail) return <div className="app-screen flex flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={t('Missing athlete context.')} className="mx-auto w-full max-w-md" /></div>;
  if (loading) return <GlassLoadingState label={t('Loading workout...')} />;
  if (error || !workout) return <div className="app-screen flex flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={error || t('Workout not found')} className="mx-auto w-full max-w-md" /></div>;

  const executionStatus = readExecutionStatus(workout);
  const matchSourceLabel = describeActivityMatchSource(workout.activityMatchSource);
  const startTime = formatStartTime(workout.startTimeUtc);
  const progressTone = executionStatus === 'partial' ? 'partial' : 'actual';
  const canCompare = Boolean(workout.activityId);
  const dateText = formatAppDate(workout.localDate || workout.activityDate || workout.date);
  const unplanned = executionStatus === 'unplanned' || isActualOnly;
  const heading = buildActivityHeading({ unplanned, routeTitle: routeState?.workoutTitle, displayTitle: workout.displayTitle, workoutName: workout.workoutName });
  const sport = sportLabel(workout.sport);
  // Unplanned: ONE tag. An unnamed run is titled with it; a named run keeps its name and wears the tag.
  const statusTag = !executionStatus || heading.titleIsUnplannedTag
    ? null
    : <StatusBadge status={executionStatus} label={getStatusBadgeDetail(executionStatus, workout.compliance)} className="self-start" />;

  // Garmin auto-laps every 1 km, so unlapped runs have laps identical to the km splits: show one table, not two.
  const lapsRepeatSplits = isActualOnly && streamState.status === 'ready' && lapsDuplicateKmSplits(workout.laps, streamState.stream.splits);
  const lapsSlot = isActualOnly && !lapsRepeatSplits ? (
    <section id="planned-vs-actual" ref={plannedVsActualRef} className="flex min-w-0 scroll-mt-28 flex-col gap-3" aria-labelledby="recorded-laps-heading" data-testid="activity-detail-section">
      <h2 id="recorded-laps-heading" className="g-label m-0">{t('Activity detail')}</h2>
      <RecordedLaps workout={workout} grades={lapGradeMap} />
    </section>
  ) : null;

  // The review page (approved 2026-10-19) replaces the planned-vs-actual layout for a planned run with steps.
  const reviewMode = comparisonMode === 'planned_vs_actual' && meaningfulStepGroups.length > 0 && Boolean(workout.activityId);
  const canMarkReviewed = !isAthlete && reviewMode && Boolean(routeState?.athleteEmail || athleteEmail);
  const toggleReviewed = async (reviewed: boolean) => {
    if (reviewSaving) return;
    setReviewSaving(true);
    const previous = reviewedAt;
    setReviewedAt(reviewed ? new Date().toISOString() : null);
    try {
      const result = await setCoachWorkoutReviewed({ athleteEmail, kind: 'activity', id: workout.activityId, reviewed });
      setReviewedAt(result.coachReviewed ? result.coachReviewedAtUtc ?? new Date().toISOString() : null);
    } catch {
      setReviewedAt(previous);
    } finally {
      setReviewSaving(false);
    }
  };
  const reviewChip = !reviewMode ? null : isAthlete
    ? (reviewedAt ? <ToneBadge tone="good" className="self-start"><CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />{t('Reviewed by the coach')}</ToneBadge> : null)
    : <ToneBadge tone={reviewedAt ? 'good' : 'partial'} className="self-start">{reviewedAt ? t('Reviewed') : t('Waiting for review')}</ToneBadge>;
  // The athlete's "How did it feel?" and "Share" are links in the date row (approved 2026-10-19); the coach reads the feedback card.
  const feedbackSlot = canGiveFeedback ? null : <AthleteFeedbackReadOnlyCard feedback={workout.athleteFeedback} />;
  // Spaced, not dot-separated: when the pair wraps to its own line no separator is left hanging at a line end.
  const metaActions = canGiveFeedback ? (
    <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1 ms-1.5" data-testid="run-meta-actions">
      <AthleteFeedbackChip
        variant="link"
        activityId={workout.activityId}
        feedback={workout.athleteFeedback}
        autoOpen={Boolean(routeState?.focusFeedback) || location.hash === `#${FEEDBACK_CARD_ID}`}
        onSaved={(saved) => setWorkout((current) => (current ? { ...current, athleteFeedback: saved } : current))}
      />
      <ShareRunButton variant="link" workout={workout} athleteEmail={athleteEmail} title={heading.title} dateText={dateText} />
    </span>
  ) : null;

  const streamSections = describeStreamSections(streamState);
  // The athlete's review page has no map and chart, so no chart tab either.
  const chartAnchor: ActivityAnchor[] = !(reviewMode && isAthlete) && (streamSections.analysis || streamState.status === 'loading') ? [{ key: 'analysis', id: ACTIVITY_SECTION_IDS.analysis, label: t('Chart') }] : [];
  const segmentsAnchor: ActivityAnchor[] = streamSections.splits || (isActualOnly && workout.laps.length > 0) ? [{ key: 'segments', id: ACTIVITY_SECTION_IDS.segments, label: t('Segments') }] : [];
  const anchors: ActivityAnchor[] = [
    { key: 'summary', id: ACTIVITY_SECTION_IDS.summary, label: t('Summary') },
    // An unplanned run's activity detail sits ahead of the chart, so its tab does too.
    ...(isActualOnly ? [...segmentsAnchor, ...chartAnchor] : [...chartAnchor, ...segmentsAnchor]),
    ...(streamSections.zones ? [{ key: 'zones', id: ACTIVITY_SECTION_IDS.zones, label: t('Zones') }] : []),
    ...(workout.activityId ? [{ key: 'chat', id: ACTIVITY_SECTION_IDS.chat, label: t('Chat'), badge: unreadMessages }] : []),
  ];

  return (
    <main className="app-screen min-w-0 overflow-x-clip px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pb-2 lg:pt-0" data-testid="workout-details-v2">
      {/* Not .app-content: it clips overflow, which would stop the anchor bar from sticking. */}
      <div className="mx-auto flex w-full min-w-0 max-w-[1520px] flex-col gap-4 lg:gap-5">
        {backNavigation}
        <PageHeader
          title={heading.title}
          subtitle={(
            <span className="flex min-w-0 flex-col gap-2">
              {statusTag || reviewChip ? <span className="flex flex-wrap items-center gap-2">{statusTag}{reviewChip}</span> : null}
              {isAthlete ? null : <AthleteIdentity athlete={coachAthlete} email={athleteEmail} />}
              <span className="t-small g-sub flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 text-g-muted" />{dateText}{startTime ? ` · ${startTime}` : ''}</span>{sport ? <><span aria-hidden="true" className="g-dot h-1 w-1" /><span>{sport}</span></> : null}{matchSourceLabel && !canGiveFeedback ? <><span aria-hidden="true" className="g-dot h-1 w-1" /><span>{matchSourceLabel}</span></> : null}{metaActions}</span>
            </span>
          )}
          actions={canGiveFeedback ? undefined : (
            <>
              {canMarkReviewed ? (
                <button type="button" className={reviewedAt ? 'g-btn g-btn-sm' : 'g-btn g-btn-accent g-btn-sm'} onClick={() => toggleReviewed(!reviewedAt)} disabled={reviewSaving} aria-pressed={Boolean(reviewedAt)} data-testid="mark-reviewed">
                  {reviewedAt ? <><CheckCircle2 aria-hidden="true" />{t('✓ Reviewed')}</> : t('Mark as reviewed')}
                </button>
              ) : null}
              {!isAthlete && reviewMode ? (
                <a href="/docs/workout-review-spec.html" target="_blank" rel="noopener" className="g-btn g-btn-sm" aria-label={t('Workout review spec')} title={t('Workout review spec')} data-testid="review-spec-link">
                  <Info aria-hidden="true" />
                </a>
              ) : null}
              <ShareRunButton workout={workout} athleteEmail={athleteEmail} title={heading.title} dateText={dateText} />
              {canCompare ? (
                <button type="button" className="g-btn g-btn-sm" onClick={() => navigate(compareHref([workout.activityId]))}>
                  <GitCompareArrows aria-hidden="true" />
                  {t('Add to compare')}
                </button>
              ) : null}
            </>
          )}
        />

        <ActivityAnchorBar anchors={anchors} />

        {reviewMode ? (
          <WorkoutReviewLayout
            workout={workout}
            groups={meaningfulStepGroups}
            complianceSteps={complianceSteps}
            planSpans={planSpans}
            streamState={streamState}
            onRetryStream={retryStream}
            athleteEmail={athleteEmail}
            isAthlete={isAthlete}
            progression={inferWorkoutTypeFromName(heading.title) === 'progression'}
            feedbackSlot={feedbackSlot}
            onUnreadChange={setUnreadMessages}
            onRecommendationSent={() => { if (!reviewedAt) toggleReviewed(true); }}
          />
        ) : (
        <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,30%)] lg:items-start lg:gap-5" data-testid="workout-details-layout">
          {/* Summary and conversation: one column on a phone (summary first, conversation last); from 1024px a sticky side column. */}
          <div className="contents lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:min-w-0 lg:flex-col lg:gap-4 lg:overflow-y-auto" data-testid="workout-details-side">
            <section id={ACTIVITY_SECTION_IDS.summary} className="order-1 flex min-w-0 scroll-mt-28 flex-col gap-4" aria-label={t('Summary')} data-testid="workout-summary">
              <GlassCard padding="sm" className="min-w-0">
                <dl className="m-0 grid grid-cols-4 gap-2" data-testid="workout-summary-metrics">
                  <SummaryStat label={t('Distance')} value={formatKm(workout.totalDistanceKm)} unit={t('km')} />
                  <SummaryStat label={t('Duration')} value={formatDuration(workout.totalTimeSeconds)} />
                  <SummaryStat label={t(AVG_PACE_LABEL)} {...splitPaceText(formatAvgPace(workout.avgPace))} />
                  <SummaryStat label={t('Avg HR')} value={workout.avgHr > 0 ? String(Math.round(workout.avgHr)) : '—'} unit={workout.avgHr > 0 ? t('bpm') : undefined} />
                </dl>
              </GlassCard>

              {isActualOnly ? null : meaningfulStepGroups.length > 0 ? (
                <PlannedVsActualCard
                  sectionRef={plannedVsActualRef}
                  workout={workout}
                  groups={meaningfulStepGroups}
                  complianceSteps={complianceSteps}
                  complianceView={complianceView}
                  title={heading.title}
                  dateText={dateText}
                  tone={progressTone}
                  mode={isPlannedOnly ? 'planned_only' : isLegacyFallback ? 'legacy_fallback' : 'full'}
                  hideTiles
                  renderStepLaps={(stepIndex) => {
                    const group = meaningfulStepGroups.find((candidate) => candidate.stepIndex === stepIndex);
                    return group && group.actualLaps.length > 0 ? <LapDetails group={group} grades={lapGradeMap} /> : null;
                  }}
                />
              ) : (
                <section ref={plannedVsActualRef} id="planned-vs-actual" className="g-glass g-card g-pad-md min-w-0"><p className="g-small g-muted m-0">{t(NO_PLANNED_STEPS_MESSAGE)}</p></section>
              )}

              {feedbackSlot}
            </section>

            <div className="order-3 min-w-0">
              <WorkoutThreadSection kind="activity" id={workout.activityId} athleteEmail={athleteEmail} onUnreadChange={setUnreadMessages} />
            </div>
          </div>

          <div className="order-2 flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1" data-testid="workout-details-main">

            {id ? <WorkoutStreamsSection state={streamState} onRetry={retryStream} plan={planSpans} progression={inferWorkoutTypeFromName(heading.title) === 'progression'} lapsSlot={lapsSlot} splitsAsDetails={lapsRepeatSplits} /> : lapsSlot}

            {!isActualOnly && supportingPhases.length > 0 ? (
              <GlassCard as="section" aria-labelledby="supporting-phases-heading" data-testid="supporting-phases-summary">
                <h2 id="supporting-phases-heading" className="g-label m-0">{t('Warm-up, rests and cool-down')}</h2>
                <table className="mt-3 w-full table-fixed border-collapse" data-testid="supporting-phases-table">
                  <thead><tr className="border-b border-[var(--g-hair)] text-start t-caption font-semibold text-g-muted"><th className="w-[28%] py-2 pe-2 text-start">{t('Part')}</th><th className="py-2 pe-2 text-start">{t('Distance')}</th><th className="py-2 pe-2 text-start">{t('Duration')}</th><th className="py-2 text-start">{t('Avg pace')}</th></tr></thead>
                  <tbody>{supportingPhases.map((phase) => <tr key={phase.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0" data-testid={`supporting-phase-${phase.key}`}><th scope="row" className="py-3 pe-2 text-start t-cell font-semibold text-g-text">{phase.label}</th><td className="whitespace-nowrap py-3 pe-2 text-start t-cell tabular-nums text-g-text-2">{phase.distanceKm ? formatDistanceValue(phase.distanceKm) : '—'}</td><td className="whitespace-nowrap py-3 pe-2 text-start t-cell tabular-nums text-g-text-2">{phase.timeSeconds ? formatDuration(phase.timeSeconds) : '—'}</td><td className="whitespace-nowrap py-3 text-start t-cell font-semibold tabular-nums text-g-text">{formatPace(phase.avgPaceSeconds)}</td></tr>)}</tbody>
                </table>
              </GlassCard>
            ) : null}
          </div>
        </div>
        )}
      </div>
    </main>
  );
}

/** Coach view: avatar + name of the athlete who ran this, linking to the athlete page when the id is known. */
function AthleteIdentity({ athlete, email }: { athlete: Athlete | null; email: string }) {
  const name = athlete?.displayName?.trim() || `${athlete?.firstName ?? ''} ${athlete?.lastName ?? ''}`.trim() || email;
  const inner = (
    <>
      <GlassAvatar name={name === email ? null : name} email={email} imageUrl={athlete?.profileImageUrl} />
      <span className="min-w-0 truncate text-base font-semibold text-g-text lg:text-lg">{name}</span>
    </>
  );
  const cls = 'inline-flex min-w-0 max-w-full items-center gap-3 self-start no-underline';
  return athlete?.athleteId
    ? <Link to={`/planning/athlete-view?athleteId=${encodeURIComponent(athlete.athleteId)}`} className={cls} data-testid="coach-athlete-identity">{inner}</Link>
    : <span className={cls} data-testid="coach-athlete-identity">{inner}</span>;
}

/** "4:22 דק'/ק"מ" -> the number and its unit, so the unit can sit small under the number. */
function splitPaceText(text: string): { value: string; unit?: string } {
  const match = /^(\S+)\s+(.+)$/.exec(text);
  return match ? { value: match[1], unit: match[2] } : { value: text };
}

function SummaryStat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="t-caption g-label">{label}</dt>
      <dd className="m-0 g-num whitespace-nowrap text-lg font-semibold leading-tight lg:text-xl">{value}</dd>
      <dd className="t-caption g-muted m-0 min-h-[1.1em] whitespace-nowrap leading-tight">{unit ?? ''}</dd>
    </div>
  );
}

function RecordedLaps({ workout, grades }: { workout: WorkoutDetailsDto; grades?: LapGradeMap }) {
  const showGrade = hasAnyLapGrade(grades, workout.laps);
  if (workout.laps.length === 0) return <p className="g-small g-muted mt-7">{t('No recorded laps are available for this Garmin run.')}</p>;
  return <div className="g-table-scroll mt-5" data-testid="recorded-laps-scroll"><table className="g-table min-w-[36rem]" data-testid="recorded-laps-table"><thead><tr><th>{t('Lap')}</th><th>{t('Distance')}</th><th>{t('Duration')}</th><th>{t('Pace')}</th>{showGrade ? <th>{t('Grade %')}</th> : null}<th className="text-end">{t('HR')}</th></tr></thead><tbody>{workout.laps.map((lap) => <tr key={`actual-lap-${lap.lapIndex}`}><td className="g-num">{lap.lapIndex + 1}</td><td className="g-num g-sub">{formatDistanceValue(lap.distanceKm)}</td><td className="g-num g-sub">{formatWorkoutLapDuration(lap)}</td><td className="g-num font-semibold">{formatLapPace(lap)}</td>{showGrade ? <td className="g-num g-sub" data-testid={`lap-grade-${lap.lapIndex}`}>{ltr(formatGrade(grades?.get(lap.lapIndex)))}</td> : null}<td className="g-num g-sub text-end">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody></table></div>;
}

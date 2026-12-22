import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { markCoachWorkoutSeen, setCoachWorkoutReviewed } from '../api/coach';
import { Link, useLocation, useParams } from 'react-router';
import { getPlanningAthletes } from '../api/coach';
import { getPlanningSession } from '../planning-session';
import type { Athlete } from '../api/planning-contracts';
import { CalendarDays, CheckCircle2 } from 'lucide-react';
import type { WorkoutComplianceStepDto, WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { CompareWithPastLink } from '../components/compare/CompareWithPastLink';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import { GlassAvatar, GlassCard, GlassEmptyState, GlassLoadingState, PageHeader, ReviewedMark, StatusBadge, ToneBadge } from '../components/glass';
import { WorkoutReviewLayout } from '../components/workouts/review/WorkoutReviewLayout';
import { COACH_CONVERSATIONS_ORIGIN, COACH_ROSTER_ORIGIN, COACH_TODAY_ORIGIN, coachWorkoutBackFallback, withBackNavigation } from '../navigation/backNavigation';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { ShareRunButton } from '../components/share/ShareComposer';
import { ScreenCardsHeading } from '../components/share/ShareScreenCards';
import { RunSummaryCard } from '../components/share/RunSummaryCard';
import { buildMainSet, buildStrip } from '../components/share/runSummaryModel';
import { buildStepBlocks } from '../utils/plannedVsActualSummary';
import { extractRouteSamples } from '../utils/streamOverlay';
import { parseIntervalPattern } from '../utils/intervalPattern';
import { inferWorkoutTypeFromName } from '../components/planning/workout-code';
import { describeStreamSections, WorkoutStreamsSection } from '../components/workouts/WorkoutStreamsSection';
import { ActivityAnchorBar, type ActivityAnchor } from '../components/workouts/ActivityAnchorBar';
import { ActivitySegmentsCard } from '../components/workouts/ActivitySegmentsCard';
import { TreadmillPaces, type TreadmillState, type TreadmillView } from '../components/workouts/TreadmillPacesEditor';
import { ACTIVITY_SECTION_IDS } from '../components/workouts/activity-anchors';
import { lapsDuplicateKmSplits } from '../utils/lapsDuplicateSplits';
import { formatLapPace, formatWorkoutLapDuration } from '../utils/lapFormat';
import { buildActivityHeading } from '../utils/activityHeading';
import { PlannedVsActualCard } from '../components/workouts/PlannedVsActualCard';
import { useWorkoutStream, type StreamState } from '../components/workouts/useWorkoutStream';
import { treadmillStream } from '../utils/treadmillSplits';
import { buildAltitudeProfile, formatGrade, lapGrades } from '../utils/streamAnalysis';
import { buildPlanSpans } from '../utils/planOverlay';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { RaceForecastResultCard } from '../components/coach/race-forecast/RaceForecastResultCard';
import { DURABILITY_SECTION_ID, DurabilityRunCard, durabilityCardShown, useRunDurability } from '../components/durability/DurabilityRunCard';
import { AthleteFeedbackChip, FEEDBACK_CARD_ID, PainFlag } from '../components/workouts/AthleteFeedback';
import { useSession } from '../session-provider';
import { formatAppDate, formatDistance, formatDuration, formatPace } from '../utils/formatters';
import { formatAvgPace } from '../utils/paceMetrics';

import { canEditFeedback, describeRpe, formatRpeLabel, isValidRpe } from '../utils/athleteFeedback';
import {
  buildComplianceSummaryView,
  buildPaceChartInputs,
  describeActivityMatchSource,
  indexComplianceSteps,
} from '../utils/workoutCompliance';
import { normalizeWorkoutStepType, summarizeSupportingPhases } from '../utils/workoutDetailsPresentation';
import { getTimeLocale, ltr, t, tk } from '../i18n/i18n.ts';

// MapLibre GL is big: the route map in the summary card loads only when a run has a GPS route.
const RunRouteMap = lazy(() => import('../components/workouts/RunRouteMap'));

const NO_PLANNED_STEPS_MESSAGE = tk('This workout does not contain planned steps.');

function formatDistanceValue(value: number) {
  return Number.isFinite(value) && value > 0 ? formatDistance(value) : '—';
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
  const { athleteEmail: sessionAthleteEmail, authContext } = useSession();
  const routeState = location.state as { athleteEmail?: string | null; workoutTitle?: string | null; comparisonAvailable?: boolean; plannedWorkoutKey?: string | null; focusPlannedVsActual?: boolean; focusFeedback?: boolean; focusTreadmill?: boolean; editFeedback?: boolean } | null;
  // Home's "treadmill pace calibration" opens the paces sheet once; closing it must not bring it back.
  const [treadmillAutoOpen, setTreadmillAutoOpen] = useState(Boolean(routeState?.focusTreadmill));
  // A push or a shared link opens a coach on /workout/<id>?athleteEmail=…, without the navigation state.
  const queryAthleteEmail = new URLSearchParams(location.search).get('athleteEmail')?.trim() || '';
  const coachViewEmail = routeState?.athleteEmail?.trim() || queryAthleteEmail;
  const athleteEmail = coachViewEmail || sessionAthleteEmail;
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  // Only the athlete who ran gives feedback (athletes only ever load their own runs); coaches read it.
  const canGiveFeedback = canEditFeedback(authContext?.role);
  const [workout, setWorkout] = useState<WorkoutDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const plannedVsActualRef = useRef<HTMLElement | null>(null);
  const [unreadMessages, setUnreadMessages] = useState(0);
  // When a coach marked the run as reviewed (null = not yet); the coach toggles it from the header.
  const [reviewedAt, setReviewedAt] = useState<string | null>(null);
  const [reviewSaving, setReviewSaving] = useState(false);
  // The chat card's "Edit feedback" opens the form; a save reloads the chat so its card shows the change. A link from another chat arrives with editFeedback.
  const [feedbackEditRequest, setFeedbackEditRequest] = useState(() => (routeState?.editFeedback ? 1 : 0));
  const [threadReload, setThreadReload] = useState(0);
  useEffect(() => { setReviewedAt(workout?.coachReviewedAtUtc ?? null); }, [workout?.coachReviewedAtUtc]);

  // A treadmill run with typed paces shows the treadmill distances; the switch reloads the watch ones in place.
  const [splitsView, setSplitsView] = useState<TreadmillView>('treadmill');
  const reloadSplits = async (view: TreadmillView) => {
    if (!athleteEmail || !id) return;
    try {
      const next = await fetchWorkoutDetails(athleteEmail, id, { watchSplits: view === 'watch' });
      setWorkout(next);
    } catch (err) {
      setError(toApiError(err).message);
    }
  };

  useEffect(() => {
    setWorkout(null);
    setError('');
    setSplitsView('treadmill');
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
    if (isAthlete || !athleteEmail || !id || !coachViewEmail) return;
    markCoachWorkoutSeen({ athleteEmail, kind: 'activity', id }).catch(() => undefined);
  }, [isAthlete, athleteEmail, id, coachViewEmail]);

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
  const { state: watchStreamState, retry: retryStream } = useWorkoutStream(athleteEmail, id);
  // Coach only, runs of 90+ moving minutes: how long the heart held the pace (owner 2026-12-16).
  const durability = useRunDurability(!isAthlete && !workout?.isTreadmill, athleteEmail, workout?.activityId, workout?.totalTimeSeconds);
  // A treadmill run with typed paces: the pace line follows the treadmill lap by lap (HR, altitude, cadence stay the watch's).
  const streamState = useMemo<StreamState>(() => (watchStreamState.status === 'ready' && workout?.isTreadmill
    ? { status: 'ready', stream: treadmillStream(watchStreamState.stream, workout.laps, workout.manualSplits) }
    : watchStreamState), [watchStreamState, workout]);
  const routeSamples = useMemo(() => (streamState.status === 'ready' ? extractRouteSamples(streamState.stream) : []), [streamState]);
  // Lap grade % interpolates the stream altitude at the cumulative lap boundaries (empty without a stream).
  const lapGradeMap = useMemo(() => (streamState.status === 'ready' && workout ? lapGrades(workout.laps, buildAltitudeProfile(streamState.stream.points)) : undefined), [streamState, workout]);
  // Planned steps placed on the run by lap boundaries, for the stream chart's plan overlay.
  const planSpans = useMemo(() => {
    if (!workout || isActualOnly || isPlannedOnly || isLegacyFallback) return undefined;
    const inputs = buildPaceChartInputs(meaningfulStepGroups, complianceSteps, { includeActual: true });
    return buildPlanSpans(workout.laps, meaningfulStepGroups, inputs);
  }, [workout, isActualOnly, isPlannedOnly, isLegacyFallback, meaningfulStepGroups, complianceSteps]);
  // The share images read this model (owner 2026-12-11): the strip, the main part, the route — drawn only in the image.
  const summaryBlocks = useMemo(() => (isActualOnly ? [] : buildStepBlocks(meaningfulStepGroups, complianceSteps)), [isActualOnly, meaningfulStepGroups, complianceSteps]);
  const summary = useMemo(() => {
    const stream = streamState.status === 'ready' ? streamState.stream : null;
    let maxHr = 0;
    for (const point of stream?.points ?? []) if (typeof point.hr === 'number' && point.hr > maxHr) maxHr = point.hr;
    return {
      strip: buildStrip(summaryBlocks),
      main: buildMainSet(summaryBlocks),
      route: extractRouteSamples(stream, 400),
      maxHr: maxHr > 0 ? maxHr : null,
    };
  }, [summaryBlocks, streamState]);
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

  const backFallback = isAthlete ? { to: '/workouts', label: t('Workouts') } : coachWorkoutBackFallback(coachAthlete?.athleteId);
  const backNavigation = <PageBackNavigation fallback={backFallback} allowedOrigins={[COACH_TODAY_ORIGIN, COACH_ROSTER_ORIGIN, COACH_CONVERSATIONS_ORIGIN, { to: '/', label: t('Home') }, { to: '/workouts', label: t('Workouts') }, { to: '/messages', label: t('Messages') }, { to: '/planning/athlete-view', label: t('Athlete') }, { to: '/planning/assignments', label: t('Calendar') }]} className="self-start" />;

  if (!athleteEmail) return <div className="app-screen flex flex-col gap-4 px-4 pt-safe lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={t('Missing athlete context.')} className="mx-auto w-full max-w-md" /></div>;
  if (loading) return <GlassLoadingState label={t('Loading workout...')} />;
  if (error || !workout) return <div className="app-screen flex flex-col gap-4 px-4 pt-safe lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={error || t('Workout not found')} className="mx-auto w-full max-w-md" /></div>;

  const executionStatus = readExecutionStatus(workout);
  const matchSourceLabel = describeActivityMatchSource(workout.activityMatchSource);
  const startTime = formatStartTime(workout.startTimeUtc);
  const progressTone = executionStatus === 'partial' ? 'partial' : 'actual';
  const dateText = formatAppDate(workout.localDate || workout.activityDate || workout.date);
  const unplanned = executionStatus === 'unplanned' || isActualOnly;
  const heading = buildActivityHeading({ unplanned, routeTitle: routeState?.workoutTitle, displayTitle: workout.displayTitle, workoutName: workout.workoutName });
  const sport = sportLabel(workout.sport);
  // Unplanned: ONE tag. An unnamed run is titled with it; a named run keeps its name and wears the tag.
  const statusTag = !executionStatus || heading.titleIsUnplannedTag
    ? null
    : <StatusBadge status={executionStatus} className="self-start" />;

  const treadmill: TreadmillState | null = workout.isTreadmill && workout.activityId ? {
    activityId: workout.activityId,
    canEdit: canGiveFeedback,
    manual: workout.manualSplits ?? null,
    view: splitsView,
    onView: (view) => {
      if (view === splitsView) return;
      setSplitsView(view);
      void reloadSplits(view);
    },
    onChanged: () => reloadSplits('treadmill'),
    laps: workout.laps,
    workoutName: workout.workoutName ?? null,
    autoOpen: treadmillAutoOpen,
    onAutoOpened: () => setTreadmillAutoOpen(false),
  } : null;
  const treadmillApplied = Boolean(treadmill && workout.manualSplits?.applied && workout.manualSplits.laps.length > 0);

  // Garmin auto-laps every 1 km, so unlapped runs have laps identical to the km splits: the card shows the km rows then.
  const lapsRepeatSplits = isActualOnly && streamState.status === 'ready' && lapsDuplicateKmSplits(workout.laps, streamState.stream.splits);
  // An unplanned run: laps and km in one folded "Activity detail" card, like the planned run's segments card.
  const activityDetailCard = isActualOnly && streamState.status !== 'loading' ? (
    <ActivitySegmentsCard
      laps={workout.laps}
      stream={streamState.status === 'ready' ? streamState.stream : null}
      lapsRepeatSplits={lapsRepeatSplits}
      grades={lapGradeMap}
      sectionId={ACTIVITY_SECTION_IDS.segments}
      headerExtra={treadmill ? <TreadmillPaces state={treadmill} /> : null}
      manualSplits={treadmillApplied ? workout.manualSplits : null}
    />
  ) : null;

  // The review page (approved 2026-10-19) replaces the planned-vs-actual layout for a planned run with steps.
  const reviewMode = comparisonMode === 'planned_vs_actual' && meaningfulStepGroups.length > 0 && Boolean(workout.activityId);
  // Any run linked to a planned workout waits for review, also one whose plan has no step groups to compare
  // (a watch file without steps): the coach marks it from here too (owner 2026-11-28, Chen's fartlek).
  const linkedToPlan = (Boolean(workout.assignedWorkoutId) || comparisonMode === 'planned_vs_actual' || comparisonMode === 'legacy_fallback') && Boolean(workout.activityId);
  const canMarkReviewed = !isAthlete && linkedToPlan && Boolean(athleteEmail);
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
  // The athlete sees the mark on any reviewed run; the coach's waiting/reviewed tag is for runs with a plan to review.
  const reviewChip = isAthlete
    ? (reviewedAt ? <ReviewedMark /> : null)
    : !linkedToPlan ? null : <ToneBadge tone={reviewedAt ? 'good' : 'partial'} className="self-start">{reviewedAt ? t('Reviewed') : t('Waiting for review')}</ToneBadge>;
  // The feedback lives in the run's chat as a card (2026-11-03); the coach's header tag jumps to it.
  const coachFeedback = !canGiveFeedback && workout.athleteFeedback && isValidRpe(workout.athleteFeedback.rpe) ? workout.athleteFeedback : null;
  const feedbackTag = coachFeedback ? (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 border-0 bg-transparent p-0"
      onClick={() => (document.querySelector('[data-comment-id="feedback"]') ?? document.getElementById(ACTIVITY_SECTION_IDS.chat))?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
      aria-label={t('Athlete feedback: {rpe}', { rpe: describeRpe(coachFeedback.rpe) })}
      data-testid="run-feedback-tag"
    >
      <ToneBadge tone="neutral" plain>{formatRpeLabel(coachFeedback.rpe)}</ToneBadge>
      {coachFeedback.pain ? <PainFlag /> : null}
    </button>
  ) : null;
  const editFeedbackInChat = canGiveFeedback ? () => setFeedbackEditRequest((value) => value + 1) : undefined;
  // Spaced, not dot-separated: when the pair wraps to its own line no separator is left hanging at a line end.
  const metaActions = canGiveFeedback ? (
    <span className="t-small flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2" data-testid="run-meta-actions">
      <AthleteFeedbackChip
        variant="link"
        activityId={workout.activityId}
        feedback={workout.athleteFeedback}
        autoOpen={Boolean(routeState?.focusFeedback) || location.hash === `#${FEEDBACK_CARD_ID}`}
        openRequest={feedbackEditRequest}
        onSaved={(saved) => {
          setWorkout((current) => (current ? { ...current, athleteFeedback: saved } : current));
          setThreadReload((value) => value + 1);
        }}
      />
      <ShareRunButton variant="link" workout={workout} athleteEmail={athleteEmail} title={heading.title} dateText={dateText} summary={summary} />
      {workout.activityId ? <CompareWithPastLink athleteEmail={athleteEmail} activityId={workout.activityId} /> : null}
    </span>
  ) : null;

  const streamSections = describeStreamSections(streamState);
  const chartAnchor: ActivityAnchor[] = (streamSections.analysis || streamState.status === 'loading') ? [{ key: 'analysis', id: ACTIVITY_SECTION_IDS.analysis, label: t('Chart') }] : [];
  const segmentsAnchor: ActivityAnchor[] = activityDetailCard || streamSections.splits ? [{ key: 'segments', id: ACTIVITY_SECTION_IDS.segments, label: t('Segments') }] : [];
  const anchors: ActivityAnchor[] = [
    { key: 'summary', id: ACTIVITY_SECTION_IDS.summary, label: t('Summary') },
    // One order for every run (2026-10-30): summary · chart · segments · zones · chat.
    ...chartAnchor,
    ...segmentsAnchor,
    ...(streamSections.zones ? [{ key: 'zones', id: ACTIVITY_SECTION_IDS.zones, label: t('Zones') }] : []),
    ...(workout.activityId ? [{ key: 'chat', id: ACTIVITY_SECTION_IDS.chat, label: t('Chat'), badge: unreadMessages }] : []),
    ...(durabilityCardShown(durability) ? [{ key: 'durability', id: DURABILITY_SECTION_ID, label: t('Durability') }] : []),
  ];

  return (
    <main className="app-screen min-w-0 overflow-x-clip px-4 pb-10 pt-safe lg:px-0 lg:pb-2 lg:pt-0" data-testid="workout-details-v2">
      {/* Not .app-content: it clips overflow, which would stop the anchor bar from sticking. */}
      <div className="mx-auto flex w-full min-w-0 max-w-[1520px] flex-col gap-4 lg:gap-5">
        {backNavigation}
        <ScreenCardsHeading title={heading.title} dateText={dateText} />
        <PageHeader
          oneLineTitle
          title={heading.title}
          subtitle={(
            <span className="flex min-w-0 flex-col gap-2">
              {isAthlete ? null : <AthleteIdentity athlete={coachAthlete} email={athleteEmail} />}
              {/* Two fixed rows under the name: date · time with the status tags, then "How was it?", Share and Compare. */}
              <span className="t-small g-sub flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2" data-testid="run-date">
                <span className="inline-flex shrink-0 items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 text-g-muted" />{dateText}{startTime ? ` · ${startTime}` : ''}</span>
                {statusTag || reviewChip || feedbackTag ? <span className="inline-flex flex-wrap items-center gap-2" data-testid="run-date-status">{statusTag}{reviewChip}{feedbackTag}</span> : null}
              </span>
              {metaActions}
              <span className="t-small g-sub flex flex-wrap items-center gap-x-2.5 gap-y-1 empty:hidden">{sport ? <span>{sport}</span> : null}{sport && matchSourceLabel && !canGiveFeedback ? <span aria-hidden="true" className="g-dot h-1 w-1" /> : null}{matchSourceLabel && !canGiveFeedback ? <span>{matchSourceLabel}</span> : null}</span>
            </span>
          )}
          actions={canGiveFeedback ? undefined : (
            <>
              {canMarkReviewed ? (
                <button type="button" className={reviewedAt ? 'g-btn g-btn-sm' : 'g-btn g-btn-accent g-btn-sm'} onClick={() => toggleReviewed(!reviewedAt)} disabled={reviewSaving} aria-pressed={Boolean(reviewedAt)} data-testid="mark-reviewed">
                  {reviewedAt ? <><CheckCircle2 aria-hidden="true" />{t('✓ Reviewed')}</> : t('Mark as reviewed')}
                </button>
              ) : null}
              <ShareRunButton workout={workout} athleteEmail={athleteEmail} title={heading.title} dateText={dateText} summary={summary} />
            </>
          )}
        />

        <ActivityAnchorBar anchors={anchors} />

        <RunSummaryCard
          id={ACTIVITY_SECTION_IDS.summary}
          distanceKm={workout.totalDistanceKm}
          timeSeconds={workout.totalTimeSeconds}
          avgPace={formatAvgPace(workout.avgPace)}
          avgHr={workout.avgHr > 0 ? workout.avgHr : null}
          maxHr={summary.maxHr}
          distanceUnit={treadmillApplied ? `${t('km')} · ${t('By the treadmill')}` : undefined}
          map={routeSamples.length >= 2 ? (
            <Suspense fallback={<GlassLoadingState label={t('Loading map...')} />}>
              <RunRouteMap samples={routeSamples} />
            </Suspense>
          ) : null}
        />

        {!isAthlete ? <RaceForecastResultCard activityId={workout.activityId} distanceKm={workout.totalDistanceKm} /> : null}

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
            onEditFeedback={editFeedbackInChat}
            threadReloadKey={threadReload}
            onUnreadChange={setUnreadMessages}
            treadmill={treadmill}
          />
        ) : (
        <div className="flex min-w-0 flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(340px,30%)] lg:items-start lg:gap-5" data-testid="workout-details-layout">
          {/* Summary and conversation: one column on a phone (summary first, conversation last); from 1024px a sticky side column. */}
          <div className="contents lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:min-w-0 lg:flex-col lg:gap-4 lg:overflow-y-auto" data-testid="workout-details-side">
            <section className="order-1 flex min-w-0 scroll-mt-28 flex-col gap-4 empty:hidden" aria-label={t('Plan vs execution')} data-testid="workout-summary">
              {/* The four numbers moved into the run summary card at the top (owner 2026-12-11). */}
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

            </section>

            <div className="order-3 min-w-0">
              <WorkoutThreadSection kind="activity" id={workout.activityId} athleteEmail={athleteEmail} onUnreadChange={setUnreadMessages} onEditFeedback={editFeedbackInChat} reloadKey={threadReload} />
            </div>
          </div>

          <div className="order-2 flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1" data-testid="workout-details-main">

            {id ? <WorkoutStreamsSection state={streamState} onRetry={retryStream} plan={planSpans} progression={inferWorkoutTypeFromName(heading.title) === 'progression'} hideSplits={isActualOnly} segments={activityDetailCard} /> : activityDetailCard}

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

        {!isAthlete && durabilityCardShown(durability) ? <DurabilityRunCard data={durability} /> : null}
      </div>
    </main>
  );
}

/** Coach view: avatar + name of the athlete who ran this, linking to the athlete page when the id is known. */
function AthleteIdentity({ athlete, email }: { athlete: Athlete | null; email: string }) {
  const location = useLocation();
  const name = athlete?.displayName?.trim() || `${athlete?.firstName ?? ''} ${athlete?.lastName ?? ''}`.trim() || email;
  const inner = (
    <>
      <GlassAvatar name={name === email ? null : name} email={email} imageUrl={athlete?.profileImageUrl} />
      <span className="min-w-0 truncate text-base font-semibold text-g-text lg:text-lg">{name}</span>
    </>
  );
  const cls = 'inline-flex min-w-0 max-w-full items-center gap-3 self-start no-underline';
  return athlete?.athleteId
    ? <Link to={`/planning/athlete-view?athleteId=${encodeURIComponent(athlete.athleteId)}`} state={withBackNavigation({}, { to: `${location.pathname}${location.search}`, label: t('Workout') })} className={cls} data-testid="coach-athlete-identity">{inner}</Link>
    : <span className={cls} data-testid="coach-athlete-identity">{inner}</span>;
}

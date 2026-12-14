import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { HomeWeekStrip } from '../components/home/HomeWeekStrip';
import { NearestGoalCard } from '../components/home/NearestGoalCard';
import { RecentRunsCard } from '../components/home/RecentRunsCard';
import { TodayCard } from '../components/home/TodayCard';
import { summarizeWorkoutStructure } from '../components/planning/builder-structure';
import { fetchUnreadWorkoutThreads } from '../api/workout-threads';
import { buildUnreadIndex } from '../utils/workoutThread';
import type {
  AthleteWorkoutListItemDto,
  WorkoutThreadUnreadItemDto,
  DashboardRange,
  HomeDashboardDto, WeeklyRunningTargetDto,
  MyProfileDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import type { AssignedWorkout } from '../api/planning-contracts';
import { fetchAthleteWorkouts, fetchHomeDashboard, fetchMyProfile, fetchMyTrainingProfile, fetchMyWeeklyRunningTarget, fetchWorkouts } from '../api/runcompare';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import {
  GlassAvatar,
  PageHeader,
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  getFirstName,
} from '../components/glass';
import { hasCoachWorkspace, isGlobalOwner, useSession } from '../session-provider';
import { formatAppDate } from '../utils/formatters';
import { GarminAppMoveCard } from '../components/home/GarminAppMoveCard';
import { IntakeHomeCard } from '../components/home/IntakeHomeCard';
import { DynamicWarmupNews } from '../components/home/DynamicWarmupNews';
import { StrengthHomeCard } from '../components/home/StrengthHomeCard';
import { TipsHomeCard } from '../components/home/TipsHomeCard';
import { PastRunsHomeCard } from '../components/past-runs/PastRunsHomeCard';
import { StrengthNews } from '../components/home/StrengthNews';
import { isStrengthAudience } from '../utils/strengthAccess.ts';
import { isTipsAudience } from '../utils/tipsAccess.ts';
import { isStrengthNewsDue } from '../utils/strengthNews.ts';
import { INTAKE_PATH, isIntakeCardShown } from '../utils/intake.ts';
import { GARMIN_HEALTH_PERMISSION_WARNING, isGarminAppMoveNeeded, isGarminHealthExportBlocked, isGarminWorkoutImportBlocked, navigateToGarminConnection, navigateToGarminReconnect, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { OldDomainNotice } from '../components/OldDomainNotice';
import { BoardToast, type BoardToastState } from '../components/coach-board/BoardToast';
import { PlanReadyHomeCard } from '../components/home/PlanReadyHomeCard';
import { NewRecordCelebration } from '../components/home/NewRecordCelebration';
import { BirthdayBanner } from '../components/birthday/BirthdayBanner';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';
import { buildThisWeekRing } from '../utils/homeWeek';
import { buildStepBarSegments, sumWeekPlannedKm } from '../utils/homeGlass';
import { buildGreeting, buildWeekProgress, buildWeekStrip, formatHomeDate } from '../utils/homeStrip';
import { buildTodayOverview, toTodayKey } from '../utils/homeToday';
import { resolveDeliveryStatusUi } from '../utils/garminDelivery';
import { withBackNavigation } from '../navigation/backNavigation';
import { getFeedbackPromptTitle, pickFeedbackPromptRun } from '../utils/athleteFeedback';
import { getLocale, ltr, t } from '../i18n/i18n.ts';
import { HEALTH_DECLARATION_PATH, isRenewalDue } from '../utils/healthDeclaration.ts';

// How many recent runs Home lists; the full history is one tap away in Workouts.
const RECENT_RUNS_ON_HOME = 3;

function toLocalDayKey(value: Date | string | null | undefined) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim();
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${parsed.getFullYear()}-${month}-${day}`;
}

function parseLocalDay(value: Date | string | null | undefined) {
  const key = toLocalDayKey(value);
  if (!key) return null;
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "Today", "Yesterday", the weekday within the last week, else the date. */
function formatRelativeWorkoutDate(value: string) {
  const workoutKey = toLocalDayKey(value);
  const today = new Date();
  const todayKey = toLocalDayKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (workoutKey && workoutKey === todayKey) return t('Today');
  if (workoutKey && workoutKey === toLocalDayKey(yesterday)) return t('Yesterday');
  const day = parseLocalDay(value);
  if (day) {
    const ageDays = Math.round((parseLocalDay(todayKey)!.getTime() - day.getTime()) / 86_400_000);
    if (ageDays > 1 && ageDays < 7) return day.toLocaleDateString(getLocale(), { weekday: 'long' });
  }
  return formatAppDate(value) || t('Date unavailable');
}

/**
 * Athlete Home answers two questions, top to bottom: what do I do today, and how is my week.
 * Garmin bar (only when disconnected), the Today card (before run / after run / rest / unplanned / no
 * plan), the 7-day strip with one progress line, the last 3
 * runs. The nearest goal gets a small countdown card; all goals live on the Me screen. Desktop: two columns 2:1, the whole screen in one view.
 */
export function Home() {
  const navigate = useNavigate();
  const location = useLocation();
  // Arriving from the Garmin connect flow: a short toast instead of a separate success screen.
  const [garminToast, setGarminToast] = useState<BoardToastState | null>(() =>
    (location.state as { garminConnected?: boolean } | null)?.garminConnected ? { id: 1, message: t('Garmin connected'), tone: 'success' } : null,
  );
  const dismissGarminToast = useCallback(() => setGarminToast(null), []);
  useEffect(() => {
    // Clear the flag so a refresh does not show the toast again.
    if (garminToast) navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { athleteEmail, authContext, garmin } = useSession();
  const [dashboard, setDashboard] = useState<HomeDashboardDto | null>(null);
  const [weeklyTarget, setWeeklyTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [athleteWorkouts, setAthleteWorkouts] = useState<AthleteWorkoutListItemDto[]>([]);
  const [todayWorkoutDetail, setTodayWorkoutDetail] = useState<AssignedWorkout | null>(null);
  const [profile, setProfile] = useState<MyProfileDto | null>(null);
  const [workoutsFailed, setWorkoutsFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const userDisplayName = authContext?.user?.fullName || authContext?.user?.displayName || t('Athlete');
  const userRole = authContext?.role || '';
  const normalizedRole = userRole.trim().toLowerCase();
  const isAthlete = normalizedRole === 'athlete';
  const canUseCoachWorkspace = hasCoachWorkspace(authContext);
  const canUseOwnerWorkspace = isGlobalOwner(authContext);
  // Same source as the Me screen: the stored profile photo first, the session's copy as fallback.
  const userProfileImageUrl = profile?.profileImageUrl?.trim() || authContext?.user?.profileImageUrl?.trim() || '';
  const clubId = authContext?.club?.clubId?.trim() || '';
  const firstName = getFirstName(userDisplayName, authContext?.user?.email);

  useEffect(() => {
    setDashboard(null);
    setWeeklyTarget(null);
    setAthleteWorkouts([]);
    setWorkoutsFailed(false);
    setTodayWorkoutDetail(null);
    setProfile(null);
    setError('');
  }, [athleteEmail]);

  const loadDashboard = async () => {
    if (!isAthlete || !athleteEmail) {
      return;
    }

    try {
      setLoading(true);
      setError('');
      const [nextDashboard, athleteWorkoutResponse, profileResponse, targetResponse] = await Promise.all([
        fetchHomeDashboard(athleteEmail, 'this-week' as DashboardRange),
        fetchAthleteWorkouts().then((response) => ({ ...response, failed: false })).catch(() => ({ items: [] as AthleteWorkoutListItemDto[], failed: true })),
        fetchMyProfile().catch(() => null),
        fetchMyWeeklyRunningTarget().catch(() => null),
      ]);
      setDashboard(nextDashboard);
      setAthleteWorkouts(athleteWorkoutResponse.items);
      setWorkoutsFailed(athleteWorkoutResponse.failed);
      setWeeklyTarget(targetResponse);
      setProfile(profileResponse);
      // Warm the Progress and Me tabs in the shared cache, so opening them right after is instant.
      void Promise.allSettled([fetchWorkouts({ athleteEmail }), fetchMyTrainingProfile()]);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, [athleteEmail, isAthlete]);

  // Workouts the coach wrote on and the athlete has not read yet. Failing quietly: it is only a hint.
  const [unreadThreads, setUnreadThreads] = useState<WorkoutThreadUnreadItemDto[]>([]);
  useEffect(() => {
    if (!isAthlete || !athleteEmail) return undefined;
    let cancelled = false;
    fetchUnreadWorkoutThreads(athleteEmail)
      .then((result) => { if (!cancelled) setUnreadThreads(result.items ?? []); })
      .catch(() => { if (!cancelled) setUnreadThreads([]); });
    return () => { cancelled = true; };
  }, [athleteEmail, isAthlete]);
  const unreadIndex = useMemo(() => buildUnreadIndex(unreadThreads), [unreadThreads]);

  // Today: planned, done or a rest day. A done day stays "Done" and shows tomorrow only as "Next".
  const todayKey = toTodayKey(new Date());
  const recentRuns = dashboard?.recentWorkouts;
  const todayOverview = useMemo(
    () => buildTodayOverview({ workouts: athleteWorkouts, runs: recentRuns ?? [], todayKey, today: dashboard?.today }),
    [athleteWorkouts, recentRuns, todayKey, dashboard?.today],
  );
  // Today's result shows "נבדק" once the coach reviewed every run of the day (or its done workout).
  const todayReviewed = useMemo(() => {
    const reviewedRuns = new Set([
      ...athleteWorkouts.filter((item) => item.activityId && item.coachReviewedAtUtc).map((item) => item.activityId),
      ...(recentRuns ?? []).filter((run) => run.coachReviewedAtUtc).map((run) => run.activityId),
    ]);
    if (todayOverview.runs.length > 0) return todayOverview.runs.every((run) => reviewedRuns.has(run.activityId));
    return todayOverview.plans.some((item) => item.state === 'done' && Boolean(item.workout.coachReviewedAtUtc));
  }, [athleteWorkouts, recentRuns, todayOverview]);
  // The open workout of the day; once it is run, the done one (its wave is drawn "played").
  const todayAssignedWorkoutId = (todayOverview.plans.find((item) => item.state !== 'done') ?? todayOverview.plans.find((item) => item.state === 'done'))?.workout.assignedWorkoutId ?? null;

  // The wave and the Garmin delivery note need the planned-workout detail.
  useEffect(() => {
    setTodayWorkoutDetail(null);
    if (!todayAssignedWorkoutId || !clubId || !athleteEmail) return undefined;
    let cancelled = false;
    getAthletePlannedWorkoutDetail(todayAssignedWorkoutId, { clubId, athleteEmail })
      .then((detail) => { if (!cancelled) setTodayWorkoutDetail(detail); })
      .catch(() => { if (!cancelled) setTodayWorkoutDetail(null); });
    return () => { cancelled = true; };
  }, [athleteEmail, clubId, todayAssignedWorkoutId]);

  if (!isAthlete) {
    return (
      <div className="app-screen px-4 pb-6 pt-safe lg:px-0 lg:pt-0">
        <GlassCard className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="g-h2 m-0">{t('Coach workspace ready')}</h1>
            <p className="g-small g-sub m-0">
              {t('Your home route is using coach context, so it will not request an athlete dashboard unless an athlete is selected explicitly.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {canUseCoachWorkspace ? (
              <Link to="/planning" className="g-btn g-btn-accent">
                {t('Open Coach Workspace')}
              </Link>
            ) : null}
            {canUseOwnerWorkspace ? (
              <Link to="/owner" className="g-btn">
                {t('Open Owner Dashboard')}
              </Link>
            ) : null}
            <Link to="/me" className="g-btn">
              {t('Open Profile')}
            </Link>
          </div>
        </GlassCard>
      </div>
    );
  }

  if (!athleteEmail) {
    return (
      <div className="app-screen flex items-center justify-center px-6">
        <GlassEmptyState title={t('No athlete email found')} description={t('Complete the login flow first so the dashboard can load local workout data.')} className="w-full max-w-md" />
      </div>
    );
  }

  if (loading && !dashboard) {
    return <GlassLoadingState label={t('Loading your week...')} />;
  }

  if (error && !dashboard) {
    return (
      <div className="app-screen flex items-center justify-center px-6">
        <GlassEmptyState
          title={t('Could not load dashboard')}
          description={error}
          className="w-full max-w-md"
          action={<button type="button" onClick={() => void loadDashboard()} className="g-btn g-btn-accent">{t('Try again')}</button>}
        />
      </div>
    );
  }

  if (!dashboard) {
    return null;
  }

  // Garmin shows on Home only when the connection needs the athlete's action.
  const garminConnectionUi = resolveGarminConnectionUi(garmin, dashboard.sync.connected);
  const showGarminAction = garminConnectionUi.kind !== 'connected';
  const weeklyTotals = dashboard.currentPeriod;
  // Whole days only, worked out on render: nothing on Home ticks.
  const weekRing = buildThisWeekRing({
    completedKm: weeklyTarget?.completedKm ?? weeklyTotals.totalDistanceKm,
    targetKm: weeklyTarget?.hasTarget ? weeklyTarget.targetKm : null,
    plannedKm: sumWeekPlannedKm(athleteWorkouts, weeklyTotals.startDate, weeklyTotals.endDate),
  });
  const weekProgress = buildWeekProgress({ doneKm: weekRing.value, totalKm: weekRing.max, totalIsTarget: Boolean(weeklyTarget?.hasTarget && weeklyTarget.targetKm), mileage: dashboard.weeklyMileage, todayKey });
  const weekStrip = buildWeekStrip({ weekStart: weeklyTotals.startDate, todayKey, workouts: athleteWorkouts, mileage: dashboard.weeklyMileage });
  const stepSegments = buildStepBarSegments(todayWorkoutDetail?.resolvedSteps);
  const stepStructure = summarizeWorkoutStructure(todayWorkoutDetail?.resolvedSteps ?? []).segments;
  const todayDelivery = todayAssignedWorkoutId && todayWorkoutDetail ? resolveDeliveryStatusUi(todayWorkoutDetail, { audience: 'athlete' }) : null;
  const recentWorkouts = dashboard.recentWorkouts.filter((workout) => Boolean(workout.activityId)).slice(0, RECENT_RUNS_ON_HOME);
  // B14-lite: ask about the newest run of the last 48 hours until the athlete rates it.
  const feedbackPromptRun = pickFeedbackPromptRun(dashboard.recentWorkouts);
  // A run of today is asked about inside the Today card ("How was it?"); an older one gets the small prompt.
  const feedbackInTodayCard = Boolean(feedbackPromptRun && todayOverview.runs.some((run) => run.activityId === feedbackPromptRun.activityId));
  // A treadmill run of today whose paces were not typed yet: the Today card offers the calibration next to "How was it?".
  const treadmillRun = dashboard.recentWorkouts.find((item) => item.isTreadmill && !item.treadmillPacesTyped
    && todayOverview.runs.some((run) => run.activityId === item.activityId)) ?? null;
  const openActivity = (workout: WorkoutSummaryListItemDto, focusPlannedVsActual = false) => {
    navigate(`/workout/${workout.activityId}`, {
      state: withBackNavigation({
        workoutTitle: workout.workoutName || t('Activity'),
        source: 'dashboard',
        focusPlannedVsActual,
      }, { to: '/', label: t('Home') }),
    });
  };

  const openFeedback = (workout: WorkoutSummaryListItemDto) => {
    navigate(`/workout/${workout.activityId}`, {
      state: withBackNavigation({
        workoutTitle: workout.workoutName || t('Activity'),
        source: 'dashboard',
        focusFeedback: true,
      }, { to: '/', label: t('Home') }),
    });
  };

  const openTreadmill = (workout: WorkoutSummaryListItemDto) => {
    navigate(`/workout/${workout.activityId}`, {
      state: withBackNavigation({
        workoutTitle: workout.workoutName || t('Activity'),
        source: 'dashboard',
        focusTreadmill: true,
      }, { to: '/', label: t('Home') }),
    });
  };

  // Today's result: planned vs actual when the run has a plan.
  const handleOpenTodayResult = (activityId: string, title: string) => {
    navigate(`/workout/${activityId}`, {
      state: withBackNavigation({
        workoutTitle: title,
        source: 'dashboard',
        focusPlannedVsActual: true,
      }, { to: '/', label: t('Home') }),
    });
  };

  const handleOpenWorkout = (workout: AthleteWorkoutListItemDto) => {
    if (!workout.assignedWorkoutId || !athleteEmail) {
      return;
    }

    navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
      state: withBackNavigation({
        preview: {
          id: workout.id,
          title: workout.title,
          date: workout.scheduledDate,
          status: workout.status === 'completed' ? 'completed' : 'scheduled',
          type: workout.type === 'planned' ? 'planned' : 'activity',
          distanceMeters: workout.distanceMeters,
          durationSeconds: workout.durationSeconds,
          avgPace: '',
          avgHr: null,
          targetSummary: workout.targetSummary || '',
          activityId: workout.activityId,
          assignedWorkoutId: workout.assignedWorkoutId,
          plannedWorkoutKey: workout.plannedWorkoutKey,
          comparisonAvailable: Boolean(workout.comparisonAvailable && workout.activityId && workout.plannedWorkoutKey),
          source: workout.source || '',
        },
        athleteEmail,
        clubId,
        source: 'dashboard',
      }, { to: '/', label: t('Home') }),
    });
  };

  return (
    <div className="app-screen g-page-stack flex min-w-0 flex-col px-4 pb-6 pt-safe lg:px-0 lg:pb-2 lg:pt-0">
      <PageHeader
        eyebrow={formatHomeDate(new Date())}
        title={buildGreeting(new Date(), firstName)}
        actions={(
          <Link to="/me" className="rounded-full lg:hidden" aria-label={t('Open profile')}>
            <GlassAvatar name={userDisplayName} email={authContext?.user?.email} imageUrl={userProfileImageUrl} />
          </Link>
        )}
      />

      {isRenewalDue(authContext?.healthDeclaration) ? (
        <GlassCard padding="sm" className="flex items-center justify-between gap-3" role="status" data-testid="health-renewal-reminder">
          <p className="m-0 min-w-0 text-[16px] text-g-text-2">{t('Your health declaration expires on {date}', { date: formatAppDate(authContext?.healthDeclaration?.validUntil) })}</p>
          <Link to={`${HEALTH_DECLARATION_PATH}?renew=1`} className="g-link shrink-0 text-[16px]">{t('Renew')}</Link>
        </GlassCard>
      ) : null}

      {showGarminAction ? (
        <GlassCard padding="sm" className="flex flex-col gap-3 border-[rgba(255,122,92,0.3)] sm:flex-row sm:items-center sm:justify-between" role="region" aria-label={t('Garmin connection')} data-testid="garmin-status-bar">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="g-h3 m-0">{garminConnectionUi.homeTitle}</h2>
            <p className="g-small g-sub m-0">{garminConnectionUi.description}</p>
          </div>
          <button
            type="button"
            onClick={() => navigateToGarminConnection(navigate)}
            className="g-btn g-btn-sm g-btn-accent shrink-0"
          >
            {garminConnectionUi.actionLabel}
          </button>
        </GlassCard>
      ) : null}

      {isGarminAppMoveNeeded(garmin) ? (
        <GarminAppMoveCard onReconnect={() => navigateToGarminReconnect(navigate)} />
      ) : null}

      {isIntakeCardShown(authContext) ? <IntakeHomeCard onOpen={() => navigate(INTAKE_PATH)} /> : null}
      {/* Two windows without a close button never stack: the strength one first, the drills one on a later visit. */}
      {isStrengthNewsDue(athleteEmail, clubId) ? <StrengthNews /> : <DynamicWarmupNews athleteEmail={athleteEmail} clubId={clubId} workouts={athleteWorkouts} />}

      {isGarminWorkoutImportBlocked(garmin) ? (
        <GarminWorkoutPermissionWarning onReconnect={() => navigateToGarminReconnect(navigate)} />
      ) : null}
      {!isGarminWorkoutImportBlocked(garmin) && isGarminHealthExportBlocked(garmin) ? (
        <GarminWorkoutPermissionWarning message={GARMIN_HEALTH_PERMISSION_WARNING} onReconnect={() => navigateToGarminReconnect(navigate)} />
      ) : null}

      <OldDomainNotice />
      <BoardToast toast={garminToast} onDismiss={dismissGarminToast} />
      {isAthlete ? <NewRecordCelebration /> : null}
      {isAthlete ? <BirthdayBanner /> : null}

      <PlanReadyHomeCard
        weekStart={weeklyTotals.startDate}
        onOpenWeek={() => navigate('/workouts')}
      />

      {error && dashboard ? (
        <GlassCard padding="sm" className="flex items-center justify-between gap-4" role="status">
          <p className="g-small g-sub m-0">{t('Showing cached dashboard data. Latest refresh failed: {error}', { error })}</p>
          <button type="button" onClick={() => void loadDashboard()} className="g-btn g-btn-sm shrink-0">
            {t('Retry')}
          </button>
        </GlassCard>
      ) : null}

      {/* One column on a phone (Today, nearest goal, week, runs). From 1024px: main column (Today, runs) and a side column (nearest goal, week), 2:1. */}
      <div className="flex min-w-0 flex-col gap-[var(--g-space-section)] lg:grid lg:grid-cols-3 lg:items-start lg:gap-5" data-testid="home-layout">
        <div className="order-1 min-w-0 lg:col-span-2 lg:col-start-1 lg:row-start-1">
          <TodayCard
            overview={todayOverview}
            loadState={workoutsFailed && todayOverview.runs.length === 0 ? 'error' : 'ready'}
            onRetry={() => void loadDashboard()}
            stepSegments={stepSegments}
            stepStructure={stepStructure}
            delivery={todayDelivery}
            onOpenWorkout={handleOpenWorkout}
            onOpenResult={handleOpenTodayResult}
            canOpenWorkout={Boolean(athleteEmail)}
            reviewed={todayReviewed}
            feedbackActivityId={feedbackInTodayCard ? feedbackPromptRun?.activityId : null}
            onRate={(activityId) => {
              const run = dashboard.recentWorkouts.find((item) => item.activityId === activityId);
              if (run) openFeedback(run);
            }}
            treadmillActivityId={treadmillRun?.activityId ?? null}
            onTreadmill={() => { if (treadmillRun) openTreadmill(treadmillRun); }}
          />
        </div>

        <div className="contents lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          <NearestGoalCard className="order-2" />
          <HomeWeekStrip className="order-3" days={weekStrip} progress={weekProgress} />
          {isStrengthAudience(athleteEmail) ? <StrengthHomeCard className="order-4" /> : null}
          {isTipsAudience(athleteEmail) ? <TipsHomeCard className="order-4" /> : null}
          <PastRunsHomeCard className="order-4" enabled={isAthlete} />
        </div>

        <RecentRunsCard
          className="order-5 lg:col-span-2 lg:col-start-1 lg:row-start-2"
          runs={recentWorkouts}
          onOpen={(workout) => openActivity(workout)}
          formatDay={(workout) => formatRelativeWorkoutDate(workout.localDate || workout.activityDate || workout.date)}
          isUnread={(workout) => unreadIndex.has({ activityId: workout.activityId, assignedWorkoutId: athleteWorkouts.find((item) => item.activityId === workout.activityId)?.assignedWorkoutId })}
        />
      </div>

      {feedbackPromptRun && !feedbackInTodayCard ? (
        <GlassCard as="section" padding="sm" aria-labelledby="feedback-prompt-heading" className="flex min-w-0 items-center justify-between gap-3" data-testid="feedback-prompt">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="feedback-prompt-heading" className="g-h3 m-0">{getFeedbackPromptTitle(feedbackPromptRun)}</h2>
            <p className="g-small g-sub m-0 truncate">{feedbackPromptRun.workoutName || t('Your run')}</p>
          </div>
          <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => openFeedback(feedbackPromptRun)}>{t('Rate it')}</button>
        </GlassCard>
      ) : null}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { GoalRecordsRow } from '../components/home/GoalRecordsRow';
import { ThisWeekCard } from '../components/home/ThisWeekCard';
import { TodayCard } from '../components/home/TodayCard';
import { UnreadThreadsCard } from '../components/home/UnreadThreadsCard';
import { fetchUnreadWorkoutThreads } from '../api/workout-threads';
import { buildUnreadIndex } from '../utils/workoutThread';
import type {
  AthleteWorkoutListItemDto,
  WorkoutThreadUnreadItemDto,
  DashboardRange,
  HomeDashboardDto, WeeklyRunningTargetDto,
  MyGoalDto,
  MyProfileDto,
  TrainingLoadResponseDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import type { AssignedWorkout } from '../api/planning-contracts';
import { fetchAthleteWorkouts, fetchHomeDashboard, fetchMyGoal, fetchMyProfile, fetchMyTrainingLoad, fetchMyWeeklyRunningTarget } from '../api/runcompare';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import {
  GlassAvatar,
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  StatusBadge,
  ToneBadge,
  getFirstName,
} from '../components/glass';
import { hasCoachWorkspace, isGlobalOwner, useSession } from '../session-provider';
import { EMPTY_METRIC, formatAppDate, formatDistanceValue, formatDuration } from '../utils/formatters';
import { AVG_PACE_LABEL, formatAvgPace } from '../utils/paceMetrics';
import { GARMIN_HEALTH_PERMISSION_WARNING, isGarminHealthExportBlocked, isGarminWorkoutImportBlocked, navigateToGarminConnection, navigateToGarminReconnect, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';
import { buildThisWeekRing, buildWeekChangeItems } from '../utils/homeWeek';
import { averageCompliance, buildStepBarSegments, formatWeekPlanCounts, isInWeek, resolveGarminSyncChip, sumWeekPlannedKm, summarizeWeekPlan } from '../utils/homeGlass';
import { buildPlanScores, percentToScore } from '../utils/planScores';
import { buildTodayOverview, toTodayKey } from '../utils/homeToday';
import { buildGoalCountdown } from '../utils/homeGoal';
import { buildHomeInsight } from '../utils/homeInsight';
import { resolveDeliveryStatusUi } from '../utils/garminDelivery';
import { withBackNavigation } from '../navigation/backNavigation';
import { getFeedbackPromptTitle, pickFeedbackPromptRun } from '../utils/athleteFeedback';
import { getLocale, t, tk, tn } from '../i18n/i18n.ts';

type AthleteGoal = {
  name: string;
  date: string;
  targetTime: string;
};

// Non-hero metric typography: tabular numbers, one size for every personal best.
const HOME_PERSONAL_BEST_VALUE_CLASS = 'g-num text-base font-semibold text-g-text-2';

// How many recent runs Home lists; the full history is one tap away in Workouts.
const RECENT_RUNS_ON_HOME = 3;

const EMPTY_GOAL: AthleteGoal = {
  name: '',
  date: '',
  targetTime: '',
};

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

function formatRelativeWorkoutDate(value: string) {
  const workoutKey = toLocalDayKey(value);
  const today = new Date();
  const todayKey = toLocalDayKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (workoutKey && workoutKey === todayKey) return t('Today');
  if (workoutKey && workoutKey === toLocalDayKey(yesterday)) return t('Yesterday');
  return formatAppDate(value) || t('Date unavailable');
}

function formatShortDay(value: string | null | undefined) {
  const day = parseLocalDay(value);
  return day ? day.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' }) : '';
}

function normalizeGoal(profile: MyProfileDto | null | undefined): AthleteGoal {
  return {
    name: profile?.goalName?.trim() || '',
    date: profile?.goalDate?.trim() || '',
    targetTime: profile?.goalTargetTime?.trim() || '',
  };
}

function normalizeGoalDto(goal: MyGoalDto | null | undefined): AthleteGoal {
  return {
    name: goal?.goalName?.trim() || '',
    date: goal?.goalDate?.trim() || '',
    targetTime: goal?.goalTargetTime?.trim() || '',
  };
}

function formatPbValue(value: number | null | undefined) {
  if (!Number.isFinite(value ?? NaN) || (value ?? 0) <= 0) return '—';
  return formatDuration(value);
}

function getPersonalBestRows(profile: MyProfileDto | null) {
  const personalBests = profile?.personalBests;
  return [
    { label: tk('5K'), value: formatPbValue(personalBests?.fiveKm) },
    { label: tk('10K'), value: formatPbValue(personalBests?.tenKm) },
    { label: tk('Half Marathon'), value: formatPbValue(personalBests?.halfMarathon) },
    { label: tk('Marathon'), value: formatPbValue(personalBests?.marathon) },
  ];
}

function TrainingLoadCard({ load, className }: { load: TrainingLoadResponseDto; className?: string }) {
  const weeks = (load.weeks ?? []).slice(-6);
  const maxTrimp = Math.max(1, ...weeks.map((week) => (Number.isFinite(week.trimp) ? week.trimp : 0)));
  const currentWeek = weeks.find((week) => week.isCurrentWeek) ?? weeks[weeks.length - 1];
  const missingHr = weeks.reduce((sum, week) => sum + (week.activitiesWithoutHr || 0), 0);

  return (
    <GlassCard as="section" aria-labelledby="training-load-heading" className={`flex min-w-0 flex-col gap-3 ${className ?? ''}`}>
      <h2 id="training-load-heading" className="g-label m-0">{t('Training load')}</h2>
      {load.hrInputsAvailable === false ? (
        <p className="g-small g-sub m-0">{t('Add resting HR and max HR in your profile to see training load.')} <Link to="/profile" className="g-link">{t('Open Profile')}</Link></p>
      ) : (
        <>
          <p className="m-0"><span className="g-mid g-num">{currentWeek ? Math.round(currentWeek.trimp) : EMPTY_METRIC}</span><span className="g-unit"> {t('TRIMP this week')}</span></p>
          <figure className="m-0" aria-label={t('Weekly training load: {weeks}', { weeks: weeks.map((week) => t('week of {date} {value}', { date: formatShortDay(week.weekStart), value: Math.round(week.trimp) })).join(', ') })} role="img">
            <div className="flex h-16 items-end gap-1.5" aria-hidden="true">
              {weeks.map((week) => (
                <span
                  key={week.weekStart}
                  className="min-w-0 flex-1 rounded-t-md"
                  style={{
                    height: `${Math.max(4, Math.round((Math.max(0, week.trimp) / maxTrimp) * 100))}%`,
                    background: week.isCurrentWeek ? 'var(--g-grad)' : 'rgba(255,255,255,0.14)',
                  }}
                />
              ))}
            </div>
          </figure>
          {missingHr > 0 ? <p className="g-small g-muted m-0">{tn(missingHr, '{count} run without heart rate not counted.', '{count} runs without heart rate not counted.')}</p> : null}
        </>
      )}
    </GlassCard>
  );
}

/**
 * Athlete Home answers two questions, top to bottom: what do I do today, and how is my week.
 * Greeting and Garmin chip, warnings, Today, This week, one insight sentence, the feedback prompt,
 * the last 3 runs, training load, and a collapsed Goal & records row.
 */
export function Home() {
  const navigate = useNavigate();
  const { athleteEmail, authContext, garmin } = useSession();
  const [dashboard, setDashboard] = useState<HomeDashboardDto | null>(null);
  const [weeklyTarget, setWeeklyTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [athleteWorkouts, setAthleteWorkouts] = useState<AthleteWorkoutListItemDto[]>([]);
  const [profile, setProfile] = useState<MyProfileDto | null>(null);
  const [trainingLoad, setTrainingLoad] = useState<TrainingLoadResponseDto | null>(null);
  const [todayWorkoutDetail, setTodayWorkoutDetail] = useState<AssignedWorkout | null>(null);
  const [goal, setGoal] = useState<AthleteGoal>(EMPTY_GOAL);
  const [workoutsFailed, setWorkoutsFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const userDisplayName = authContext?.user?.fullName || authContext?.user?.displayName || t('Athlete');
  const userRole = authContext?.role || '';
  const normalizedRole = userRole.trim().toLowerCase();
  const isAthlete = normalizedRole === 'athlete';
  const canUseCoachWorkspace = hasCoachWorkspace(authContext);
  const canUseOwnerWorkspace = isGlobalOwner(authContext);
  const userProfileImageUrl = authContext?.user?.profileImageUrl?.trim() || '';
  const clubId = authContext?.club?.clubId?.trim() || '';
  const firstName = getFirstName(userDisplayName, authContext?.user?.email);

  useEffect(() => {
    setDashboard(null);
    setWeeklyTarget(null);
    setAthleteWorkouts([]);
    setWorkoutsFailed(false);
    setProfile(null);
    setTrainingLoad(null);
    setTodayWorkoutDetail(null);
    setGoal(EMPTY_GOAL);
    setError('');
  }, [athleteEmail]);

  const loadDashboard = async () => {
    if (!isAthlete || !athleteEmail) {
      return;
    }

    try {
      setLoading(true);
      setError('');
      const [nextDashboard, athleteWorkoutResponse, goalResponse, profileResponse, targetResponse, loadResponse] = await Promise.all([
        fetchHomeDashboard(athleteEmail, 'this-week' as DashboardRange),
        fetchAthleteWorkouts().then((response) => ({ ...response, failed: false })).catch(() => ({ items: [] as AthleteWorkoutListItemDto[], failed: true })),
        fetchMyGoal().catch(() => null),
        fetchMyProfile().catch(() => null),
        fetchMyWeeklyRunningTarget().catch(() => null),
        // D5: optional; the card stays hidden when the endpoint is not available yet.
        fetchMyTrainingLoad(5).catch(() => null),
      ]);
      const nextGoal = normalizeGoalDto(goalResponse);
      setDashboard(nextDashboard);
      setAthleteWorkouts(athleteWorkoutResponse.items);
      setWorkoutsFailed(athleteWorkoutResponse.failed);
      setProfile(profileResponse);
      setWeeklyTarget(targetResponse);
      setTrainingLoad(loadResponse);
      setGoal(nextGoal);
      if (!goalResponse && profileResponse) {
        setGoal(normalizeGoal(profileResponse));
      }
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
  const todayAssignedWorkoutId = todayOverview.plans.find((item) => item.state !== 'done')?.workout.assignedWorkoutId ?? null;

  // The step bar and the Garmin delivery line need the planned-workout detail.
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
      <div className="app-screen px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:px-0 lg:pt-0">
        <GlassCard className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="g-h2 m-0">{t('Coach workspace ready')}</h1>
            <p className="g-small g-sub m-0">
              {t('Your home route is using coach context, so it will not request an athlete dashboard unless an athlete is selected explicitly.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {canUseCoachWorkspace ? (
              <Link to="/coach" className="g-btn g-btn-accent">
                {t('Open Coach Workspace')}
              </Link>
            ) : null}
            {canUseOwnerWorkspace ? (
              <Link to="/owner" className="g-btn">
                {t('Open Owner Dashboard')}
              </Link>
            ) : null}
            <Link to="/profile" className="g-btn">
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

  const garminConnectionUi = resolveGarminConnectionUi(garmin, dashboard.sync.connected);
  const showGarminAction = garminConnectionUi.kind !== 'connected';
  const garminChip = resolveGarminSyncChip({
    connected: !showGarminAction,
    syncStatus: garmin?.status === 'syncing' ? 'syncing' : dashboard.sync.status,
    lastSyncAt: garmin?.lastSyncAt,
  });
  const weeklyTotals = dashboard.currentPeriod;
  const personalBestRows = getPersonalBestRows(profile);
  // Whole days only, worked out on render: nothing on Home ticks.
  const goalCountdown = buildGoalCountdown(goal.date);
  const weekChangeItems = buildWeekChangeItems(dashboard.changes, weeklyTotals.totalRuns);
  const weekPlan = summarizeWeekPlan(athleteWorkouts, weeklyTotals.startDate, weeklyTotals.endDate);
  const weekCompliance = averageCompliance(athleteWorkouts.filter((item) => isInWeek(item.scheduledDate, weeklyTotals.startDate, weeklyTotals.endDate)));
  // Adherence (done of due) and execution (how well the done runs hit their targets) stay two numbers.
  const weekScores = buildPlanScores({ doneCount: weekPlan.done, missedCount: weekPlan.missed, executionScore: percentToScore(weekCompliance.scorePercent) });
  const weekRing = buildThisWeekRing({
    completedKm: weeklyTarget?.completedKm ?? weeklyTotals.totalDistanceKm,
    targetKm: weeklyTarget?.hasTarget ? weeklyTarget.targetKm : null,
    plannedKm: sumWeekPlannedKm(athleteWorkouts, weeklyTotals.startDate, weeklyTotals.endDate),
  });
  const weekRangeLabel = [formatShortDay(weeklyTotals.startDate), formatShortDay(weeklyTotals.endDate)].filter(Boolean).join(' – ');
  const insightText = buildHomeInsight(dashboard.insight);
  const stepSegments = buildStepBarSegments(todayWorkoutDetail?.resolvedSteps);
  const todayDelivery = todayAssignedWorkoutId && todayWorkoutDetail ? resolveDeliveryStatusUi(todayWorkoutDetail, { audience: 'athlete' }) : null;
  const recentWorkouts = dashboard.recentWorkouts.filter((workout) => Boolean(workout.activityId)).slice(0, RECENT_RUNS_ON_HOME);
  // B14-lite: ask about the newest run of the last 48 hours until the athlete rates it.
  const feedbackPromptRun = pickFeedbackPromptRun(dashboard.recentWorkouts);
  const hasTrainingLoad = Boolean(trainingLoad && (trainingLoad.weeks?.length ?? 0) > 0);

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
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3" data-glass="page-header">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="g-h1 m-0 break-words">{firstName ? t('Hi {name}', { name: firstName }) : t('Hi there')}</h1>
          {garminChip ? (
            <ToneBadge tone={garminChip.tone} className="self-start">{garminChip.text}</ToneBadge>
          ) : null}
        </div>
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to="/calendar" className="g-btn hidden lg:inline-flex">{t('Open calendar')}</Link>
          <Link to="/profile" className="rounded-full lg:hidden" aria-label={t('Open profile')}>
            <GlassAvatar name={userDisplayName} email={authContext?.user?.email} imageUrl={userProfileImageUrl} />
          </Link>
        </div>
      </header>

      {showGarminAction ? (
        <GlassCard className="flex flex-col gap-3 border-[rgba(255,122,92,0.3)] sm:flex-row sm:items-center sm:justify-between" role="region" aria-label={t('Garmin connection')}>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="g-h3 m-0">{garminConnectionUi.homeTitle}</h2>
            <p className="g-small g-sub m-0">{garminConnectionUi.description}</p>
          </div>
          <button
            type="button"
            onClick={() => navigateToGarminConnection(navigate)}
            className="g-btn g-btn-accent shrink-0"
          >
            {garminConnectionUi.actionLabel}
          </button>
        </GlassCard>
      ) : null}

      {isGarminWorkoutImportBlocked(garmin) ? (
        <GarminWorkoutPermissionWarning onReconnect={() => navigateToGarminReconnect(navigate)} />
      ) : null}
      {!isGarminWorkoutImportBlocked(garmin) && isGarminHealthExportBlocked(garmin) ? (
        <GarminWorkoutPermissionWarning message={GARMIN_HEALTH_PERMISSION_WARNING} onReconnect={() => navigateToGarminReconnect(navigate)} />
      ) : null}

      {error && dashboard ? (
        <GlassCard padding="sm" className="flex items-center justify-between gap-4" role="status">
          <p className="g-small g-sub m-0">{t('Showing cached dashboard data. Latest refresh failed: {error}', { error })}</p>
          <button type="button" onClick={() => void loadDashboard()} className="g-btn g-btn-sm shrink-0">
            {t('Retry')}
          </button>
        </GlassCard>
      ) : null}

      <UnreadThreadsCard
        rows={unreadThreads.map((item) => ({
          key: item.threadKey,
          title: (item.kind === 'assignment'
            ? athleteWorkouts.find((workout) => workout.assignedWorkoutId === item.id)?.title
            : dashboard.recentWorkouts.find((workout) => workout.activityId === item.id)?.workoutName) || t('A workout'),
        }))}
        onOpen={(key) => {
          const item = unreadThreads.find((entry) => entry.threadKey === key);
          if (!item) return;
          navigate(item.kind === 'assignment' ? `/workouts/scheduled/${item.id}` : `/workout/${item.id}`, {
            state: withBackNavigation({ source: 'dashboard' }, { to: '/', label: t('Home') }),
          });
        }}
      />

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="min-w-0 lg:col-span-2">
        <TodayCard
          overview={todayOverview}
          loadState={workoutsFailed && todayOverview.runs.length === 0 ? 'error' : 'ready'}
          onRetry={() => void loadDashboard()}
          stepSegments={stepSegments}
          delivery={todayDelivery}
          onOpenWorkout={handleOpenWorkout}
          onOpenResult={handleOpenTodayResult}
          canOpenWorkout={Boolean(athleteEmail)}
        />
        </div>

        <div className="min-w-0 lg:col-span-2">
        <ThisWeekCard
          ring={weekRing}
          scores={weekScores}
          plannedTotal={weekPlan.total}
          countsText={formatWeekPlanCounts(weekPlan)}
          totalRuns={weeklyTotals.totalRuns}
          totalTimeSeconds={weeklyTotals.totalTimeSeconds}
          mileage={dashboard.weeklyMileage}
          changeItems={weekChangeItems}
          rangeLabel={weekRangeLabel}
        />
        </div>
      </div>

      {insightText ? (
        <p className="g-body g-sub m-0 px-1" data-testid="home-insight">{insightText}</p>
      ) : null}

      {feedbackPromptRun ? (
        <GlassCard as="section" padding="sm" aria-labelledby="feedback-prompt-heading" className="flex min-w-0 items-center justify-between gap-3" data-testid="feedback-prompt">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="feedback-prompt-heading" className="g-h3 m-0">{getFeedbackPromptTitle(feedbackPromptRun)}</h2>
            <p className="g-small g-sub m-0 truncate">
              {[feedbackPromptRun.workoutName || t('Your run'), feedbackPromptRun.totalDistanceKm > 0 ? `${formatDistanceValue(feedbackPromptRun.totalDistanceKm)} ${t('km')}` : ''].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button type="button" className="g-btn shrink-0" onClick={() => openFeedback(feedbackPromptRun)}>{t('Rate it')}</button>
        </GlassCard>
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <GlassCard as="section" aria-labelledby="recent-workouts-heading" className={`${hasTrainingLoad ? '' : 'lg:col-span-2'} flex min-w-0 flex-col gap-2`}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="recent-workouts-heading" className="g-label m-0">{t('Recent runs')}</h2>
            <Link to="/workouts" className="g-link inline-flex min-h-[44px] items-center text-sm">{t('See all')}</Link>
          </div>
          {recentWorkouts.length > 0 ? (
            <ul className="g-list m-0 list-none p-0">
              {recentWorkouts.map((workout) => {
                const status = readExecutionStatus(workout);
                return (
                  <li key={workout.activityId}>
                    <button type="button" onClick={() => openActivity(workout)} className="flex min-h-[44px] w-full min-w-0 items-center gap-3 bg-transparent py-2 text-start text-inherit">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm">
                          {unreadIndex.has({ activityId: workout.activityId, assignedWorkoutId: athleteWorkouts.find((item) => item.activityId === workout.activityId)?.assignedWorkoutId }) ? <span className="me-2 inline-block h-2 w-2 rounded-full bg-[var(--g-accent)] align-middle" role="img" aria-label={t('Unread messages')} /> : null}
                          {workout.workoutName || t('Activity')}
                        </span>
                        <span className="g-small g-muted">{formatRelativeWorkoutDate(workout.localDate || workout.activityDate || workout.date)}</span>
                      </span>
                      <span className="g-num w-16 shrink-0 text-end text-sm">{workout.totalDistanceKm > 0 ? `${formatDistanceValue(workout.totalDistanceKm)} ${t('km')}` : EMPTY_METRIC}</span>
                      <span className="g-num hidden w-20 shrink-0 text-end text-sm sm:block" title={t(AVG_PACE_LABEL)}>{formatAvgPace(workout.avgPace)}</span>
                      <span className="shrink-0">{status ? <StatusBadge status={status} /> : null}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="g-small g-sub m-0">{t('No synced runs yet.')}</p>
          )}
        </GlassCard>

        {hasTrainingLoad && trainingLoad ? <TrainingLoadCard load={trainingLoad} /> : null}
      </div>

      <GoalRecordsRow goal={goal} countdown={goalCountdown} personalBests={personalBestRows} valueClassName={HOME_PERSONAL_BEST_VALUE_CLASS} />
    </div>
  );
}

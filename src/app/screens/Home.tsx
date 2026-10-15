import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Trophy } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { WeeklyMileageChart } from '../components/home/WeeklyMileageChart';
import type {
  AthleteWorkoutListItemDto,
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
  KeyValueRow,
  ProgressBar,
  Ring,
  StatTile,
  StatusBadge,
  ToneBadge,
  getFirstName,
} from '../components/glass';
import { hasCoachWorkspace, isGlobalOwner, useSession } from '../session-provider';
import { EMPTY_METRIC, formatAppDate, formatDistance, formatDistanceValue, formatDuration, formatPace } from '../utils/formatters';
import { AVG_PACE_LABEL, formatAvgPace } from '../utils/paceMetrics';
import { isGarminWorkoutImportBlocked, navigateToGarminConnection, navigateToGarminReconnect, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';
import { buildWeekChangeItems } from '../utils/homeWeek';
import { averageCompliance, buildStepBarSegments, isInWeek, summarizeWeekPlan } from '../utils/homeGlass';
import { ADHERENCE_HINT, ADHERENCE_LABEL, EXECUTION_HINT, EXECUTION_LABEL, buildPlanScores, percentToScore } from '../utils/planScores';
import { withBackNavigation } from '../navigation/backNavigation';
import { getFeedbackPromptTitle, pickFeedbackPromptRun } from '../utils/athleteFeedback';

type AthleteGoal = {
  name: string;
  date: string;
  targetTime: string;
};

type GoalCountdown = {
  months: string;
  weeks: string;
  days: string;
  hours: string;
  minutes: string;
  seconds: string;
  status: 'idle' | 'live' | 'passed' | 'invalid';
};

// Non-hero metric typography: tabular numbers, one size for every weekly total / personal best.
const HOME_METRIC_VALUE_CLASS = 'g-num text-lg font-semibold text-g-text';
const HOME_PERSONAL_BEST_VALUE_CLASS = 'g-num text-base font-semibold text-g-text-2';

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
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (workoutKey && workoutKey === todayKey) return 'Today';
  if (workoutKey && workoutKey === toLocalDayKey(tomorrow)) return 'Tomorrow';
  if (workoutKey && workoutKey === toLocalDayKey(yesterday)) return 'Yesterday';
  return formatAppDate(value) || 'Date unavailable';
}

function formatShortDay(value: string | null | undefined) {
  const day = parseLocalDay(value);
  return day ? day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
}

function formatSyncTime(value: string | null | undefined) {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function pickLastActivity(workouts: WorkoutSummaryListItemDto[]) {
  return [...(workouts || [])]
    .filter((workout) => Boolean(workout.activityId))
    .sort((left, right) => {
      const rightDate = Date.parse(right.activityDate || right.date || '');
      const leftDate = Date.parse(left.activityDate || left.date || '');
      return (Number.isNaN(rightDate) ? 0 : rightDate) - (Number.isNaN(leftDate) ? 0 : leftDate);
    })[0] ?? null;
}

function pickNextWorkout(workouts: AthleteWorkoutListItemDto[]) {
  const todayKey = toLocalDayKey(new Date());
  return [...(workouts || [])]
    .filter((workout) => {
      const status = (workout.status || '').trim().toLowerCase();
      const scheduledKey = toLocalDayKey(workout.scheduledDate);
      // The backend status wins when present: only workouts still "planned" are upcoming.
      const executionStatus = readExecutionStatus(workout);
      if (executionStatus && executionStatus !== 'planned') return false;
      return status === 'scheduled' && scheduledKey && scheduledKey >= todayKey;
    })
    .sort((left, right) => toLocalDayKey(left.scheduledDate).localeCompare(toLocalDayKey(right.scheduledDate)))[0] ?? null;
}

function formatTotalDuration(totalSeconds: number | null | undefined) {
  return formatDuration(totalSeconds != null && totalSeconds > 0 ? totalSeconds : 0);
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

function getGoalCountdownTarget(date: string) {
  const goalDay = parseLocalDay(date);
  if (!goalDay) return null;
  return new Date(goalDay.getFullYear(), goalDay.getMonth(), goalDay.getDate(), 23, 59, 59, 999);
}

function buildGoalCountdown(date: string, now = new Date()): GoalCountdown {
  if (!date.trim()) {
    return {
      months: '0',
      weeks: '0',
      days: '0',
      hours: '00',
      minutes: '00',
      seconds: '00',
      status: 'idle',
    };
  }

  const target = getGoalCountdownTarget(date);
  if (!target) {
    return {
      months: '0',
      weeks: '0',
      days: '0',
      hours: '00',
      minutes: '00',
      seconds: '00',
      status: 'invalid',
    };
  }

  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) {
    return {
      months: '0',
      weeks: '0',
      days: '0',
      hours: '00',
      minutes: '00',
      seconds: '00',
      status: 'passed',
    };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const totalDays = Math.floor(totalSeconds / 86400);
  const months = Math.floor(totalDays / 30);
  const weeks = Math.floor((totalDays % 30) / 7);
  const days = totalDays % 7;
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    months: String(months),
    weeks: String(weeks),
    days: String(days),
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
    status: 'live',
  };
}

function formatGoalCountdownText(countdown: GoalCountdown) {
  if (countdown.status === 'live') {
    const dateParts = [
      Number(countdown.months) > 0 ? `${countdown.months}mo` : '',
      Number(countdown.weeks) > 0 ? `${countdown.weeks}w` : '',
      Number(countdown.days) > 0 ? `${countdown.days}d` : '',
    ].filter(Boolean);
    const time = `${countdown.hours}:${countdown.minutes}:${countdown.seconds}`;
    return dateParts.length > 0 ? `${dateParts.join(' ')} · ${time}` : time;
  }

  if (countdown.status === 'passed') {
    return 'Goal date passed · 00:00:00';
  }

  return '';
}

function formatPbValue(value: number | null | undefined) {
  if (!Number.isFinite(value ?? NaN) || (value ?? 0) <= 0) return '—';
  return formatDuration(value);
}

function getPersonalBestRows(profile: MyProfileDto | null) {
  const personalBests = profile?.personalBests;
  return [
    { label: '5K', value: formatPbValue(personalBests?.fiveKm) },
    { label: '10K', value: formatPbValue(personalBests?.tenKm) },
    { label: 'Half Marathon', value: formatPbValue(personalBests?.halfMarathon) },
    { label: 'Marathon', value: formatPbValue(personalBests?.marathon) },
  ];
}

function TrainingLoadCard({ load, className }: { load: TrainingLoadResponseDto; className?: string }) {
  const weeks = (load.weeks ?? []).slice(-6);
  const maxTrimp = Math.max(1, ...weeks.map((week) => (Number.isFinite(week.trimp) ? week.trimp : 0)));
  const currentWeek = weeks.find((week) => week.isCurrentWeek) ?? weeks[weeks.length - 1];
  const missingHr = weeks.reduce((sum, week) => sum + (week.activitiesWithoutHr || 0), 0);

  return (
    <GlassCard as="section" aria-labelledby="training-load-heading" className={`flex min-w-0 flex-col gap-3 ${className ?? ''}`}>
      <h2 id="training-load-heading" className="g-label m-0">Training load</h2>
      {load.hrInputsAvailable === false ? (
        <p className="g-small g-sub m-0">Add resting HR and max HR to your <Link to="/profile" className="g-link">profile</Link> to see training load.</p>
      ) : (
        <>
          <p className="m-0"><span className="g-mid g-num">{currentWeek ? Math.round(currentWeek.trimp) : EMPTY_METRIC}</span><span className="g-unit"> TRIMP this week</span></p>
          <figure className="m-0" aria-label={`Weekly training load: ${weeks.map((week) => `week of ${formatShortDay(week.weekStart)} ${Math.round(week.trimp)}`).join(', ')}`} role="img">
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
          {missingHr > 0 ? <p className="g-small g-muted m-0">{missingHr} {missingHr === 1 ? 'run' : 'runs'} without heart rate not counted.</p> : null}
        </>
      )}
    </GlassCard>
  );
}

export function Home() {
  const navigate = useNavigate();
  const { athleteEmail, authContext, garmin } = useSession();
  const [dashboard, setDashboard] = useState<HomeDashboardDto | null>(null);
  const [weeklyTarget, setWeeklyTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [athleteWorkouts, setAthleteWorkouts] = useState<AthleteWorkoutListItemDto[]>([]);
  const [profile, setProfile] = useState<MyProfileDto | null>(null);
  const [trainingLoad, setTrainingLoad] = useState<TrainingLoadResponseDto | null>(null);
  const [nextWorkoutDetail, setNextWorkoutDetail] = useState<AssignedWorkout | null>(null);
  const [goal, setGoal] = useState<AthleteGoal>(EMPTY_GOAL);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [goalNow, setGoalNow] = useState(() => Date.now());

  const userDisplayName = authContext?.user?.fullName || authContext?.user?.displayName || 'Athlete';
  const userRole = authContext?.role || '';
  const normalizedRole = userRole.trim().toLowerCase();
  const isAthlete = normalizedRole === 'athlete';
  const canUseCoachWorkspace = hasCoachWorkspace(authContext);
  const canUseOwnerWorkspace = isGlobalOwner(authContext);
  const userProfileImageUrl = authContext?.user?.profileImageUrl?.trim() || '';
  const clubId = authContext?.club?.clubId?.trim() || '';
  const firstName = getFirstName(userDisplayName, authContext?.user?.email) || 'there';

  useEffect(() => {
    setDashboard(null);
    setWeeklyTarget(null);
    setAthleteWorkouts([]);
    setProfile(null);
    setTrainingLoad(null);
    setNextWorkoutDetail(null);
    setGoal(EMPTY_GOAL);
    setError('');
  }, [athleteEmail]);

  useEffect(() => {
    if (!goal.date.trim()) {
      return undefined;
    }

    setGoalNow(Date.now());
    const intervalId = window.setInterval(() => {
      setGoalNow(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [goal.date]);

  const loadDashboard = async () => {
    if (!isAthlete || !athleteEmail) {
      return;
    }

    try {
      setLoading(true);
      setError('');
      const [nextDashboard, athleteWorkoutResponse, goalResponse, profileResponse, targetResponse, loadResponse] = await Promise.all([
        fetchHomeDashboard(athleteEmail, 'this-week' as DashboardRange),
        fetchAthleteWorkouts().catch(() => ({ items: [] as AthleteWorkoutListItemDto[] })),
        fetchMyGoal().catch(() => null),
        fetchMyProfile().catch(() => null),
        fetchMyWeeklyRunningTarget().catch(() => null),
        // D5: optional; the card stays hidden when the endpoint is not available yet.
        fetchMyTrainingLoad(5).catch(() => null),
      ]);
      const nextGoal = normalizeGoalDto(goalResponse);
      setDashboard(nextDashboard);
      setAthleteWorkouts(athleteWorkoutResponse.items);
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

  const nextWorkout = useMemo(() => pickNextWorkout(athleteWorkouts), [athleteWorkouts]);
  const nextAssignedWorkoutId = nextWorkout?.assignedWorkoutId ?? null;

  // The step bar needs the resolved steps, which only the planned-workout detail carries.
  useEffect(() => {
    setNextWorkoutDetail(null);
    if (!nextAssignedWorkoutId || !clubId || !athleteEmail) return undefined;
    let cancelled = false;
    getAthletePlannedWorkoutDetail(nextAssignedWorkoutId, { clubId, athleteEmail })
      .then((detail) => { if (!cancelled) setNextWorkoutDetail(detail); })
      .catch(() => { if (!cancelled) setNextWorkoutDetail(null); });
    return () => { cancelled = true; };
  }, [athleteEmail, clubId, nextAssignedWorkoutId]);

  if (!isAthlete) {
    return (
      <div className="app-screen px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:px-0 lg:pt-0">
        <GlassCard className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="g-h2 m-0">Coach workspace ready</h1>
            <p className="g-small g-sub m-0">
              Your home route is using coach context, so it will not request an athlete dashboard unless an athlete is selected explicitly.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {canUseCoachWorkspace ? (
              <Link to="/coach" className="g-btn g-btn-accent">
                Open Coach Workspace
              </Link>
            ) : null}
            {canUseOwnerWorkspace ? (
              <Link to="/owner" className="g-btn">
                Open Owner Dashboard
              </Link>
            ) : null}
            <Link to="/profile" className="g-btn">
              Open Profile
            </Link>
          </div>
        </GlassCard>
      </div>
    );
  }

  if (!athleteEmail) {
    return (
      <div className="app-screen flex items-center justify-center px-6">
        <GlassEmptyState title="No athlete email found" description="Complete the login flow first so the dashboard can load local workout data." className="w-full max-w-md" />
      </div>
    );
  }

  if (loading && !dashboard) {
    return <GlassLoadingState label="Loading your week..." />;
  }

  if (error && !dashboard) {
    return (
      <div className="app-screen flex items-center justify-center px-6">
        <GlassEmptyState
          title="Could not load dashboard"
          description={error}
          className="w-full max-w-md"
          action={<button type="button" onClick={() => void loadDashboard()} className="g-btn g-btn-accent">Try again</button>}
        />
      </div>
    );
  }

  if (!dashboard) {
    return null;
  }

  const garminConnectionUi = resolveGarminConnectionUi(garmin, dashboard.sync.connected);
  const showGarminAction = garminConnectionUi.kind !== 'connected';
  const lastActivity = pickLastActivity(dashboard.recentWorkouts);
  const weeklyTotals = dashboard.currentPeriod;
  const personalBestRows = getPersonalBestRows(profile);
  const hasAnyPersonalBest = personalBestRows.some((row) => row.value !== '—');
  const hasGoal = Boolean(goal.name || goal.date || goal.targetTime);
  const goalCountdown = buildGoalCountdown(goal.date, new Date(goalNow));
  const goalCountdownText = formatGoalCountdownText(goalCountdown);
  const weekChangeItems = buildWeekChangeItems(dashboard.changes, weeklyTotals.totalRuns);
  const weekPlan = summarizeWeekPlan(athleteWorkouts, weeklyTotals.startDate, weeklyTotals.endDate);
  const weekCompliance = averageCompliance(athleteWorkouts.filter((item) => isInWeek(item.scheduledDate, weeklyTotals.startDate, weeklyTotals.endDate)));
  // Adherence (done of due) and execution (how well the done runs hit their targets) stay two numbers.
  const weekScores = buildPlanScores({ doneCount: weekPlan.done, missedCount: weekPlan.missed, executionScore: percentToScore(weekCompliance.scorePercent) });
  const weekDoneSub = [weekPlan.missed > 0 ? `${weekPlan.missed} missed` : '', weekPlan.upcoming > 0 ? `${weekPlan.upcoming} to come` : ''].filter(Boolean).join(' · ');
  const stepSegments = buildStepBarSegments(nextWorkoutDetail?.resolvedSteps);
  const nextPace = nextWorkoutDetail?.estimatedAvgPaceSecondsPerKm ?? null;
  const weekRangeLabel = [formatShortDay(weeklyTotals.startDate), formatShortDay(weeklyTotals.endDate)].filter(Boolean).join(' – ');
  const syncTime = formatSyncTime(garmin?.lastSyncAt);
  const planProgressText = weekPlan.total > 0 ? `${weekPlan.done} of ${weekPlan.total} planned workouts done` : `${weeklyTotals.totalRuns} ${weeklyTotals.totalRuns === 1 ? 'run' : 'runs'} this week`;
  const recentWorkouts = dashboard.recentWorkouts.filter((workout) => Boolean(workout.activityId)).slice(0, 4);
  // B14-lite: ask about the newest run of the last 48 hours until the athlete rates it.
  const feedbackPromptRun = pickFeedbackPromptRun(dashboard.recentWorkouts);
  const hasTrainingLoad = Boolean(trainingLoad && (trainingLoad.weeks?.length ?? 0) > 0);
  const targetKm = weeklyTarget?.hasTarget ? weeklyTarget.targetKm ?? 0 : 0;
  const completedKm = weeklyTarget?.completedKm ?? weeklyTotals.totalDistanceKm;
  const targetPercent = targetKm > 0 ? Math.round((completedKm / targetKm) * 100) : null;

  const canOpenLastActivity = Boolean(lastActivity?.activityId);
  const canOpenNextWorkout = Boolean(nextWorkout?.assignedWorkoutId && athleteEmail);

  const openActivity = (workout: WorkoutSummaryListItemDto, focusPlannedVsActual = false) => {
    navigate(`/workout/${workout.activityId}`, {
      state: withBackNavigation({
        workoutTitle: workout.workoutName || 'Activity',
        source: 'dashboard',
        focusPlannedVsActual,
      }, { to: '/', label: 'Home' }),
    });
  };

  const openFeedback = (workout: WorkoutSummaryListItemDto) => {
    navigate(`/workout/${workout.activityId}`, {
      state: withBackNavigation({
        workoutTitle: workout.workoutName || 'Activity',
        source: 'dashboard',
        focusFeedback: true,
      }, { to: '/', label: 'Home' }),
    });
  };

  const handleOpenLastActivity = () => {
    if (!lastActivity?.activityId) {
      return;
    }

    openActivity(lastActivity, true);
  };

  const handleOpenNextWorkout = () => {
    if (!nextWorkout?.assignedWorkoutId || !athleteEmail) {
      return;
    }

    navigate(`/workouts/scheduled/${nextWorkout.assignedWorkoutId}`, {
      state: withBackNavigation({
        preview: {
          id: nextWorkout.id,
          title: nextWorkout.title,
          date: nextWorkout.scheduledDate,
          status: nextWorkout.status === 'completed' ? 'completed' : 'scheduled',
          type: nextWorkout.type === 'planned' ? 'planned' : 'activity',
          distanceMeters: nextWorkout.distanceMeters,
          durationSeconds: nextWorkout.durationSeconds,
          avgPace: '',
          avgHr: null,
          targetSummary: nextWorkout.targetSummary || '',
          activityId: nextWorkout.activityId,
          assignedWorkoutId: nextWorkout.assignedWorkoutId,
          plannedWorkoutKey: nextWorkout.plannedWorkoutKey,
          comparisonAvailable: Boolean(nextWorkout.comparisonAvailable && nextWorkout.activityId && nextWorkout.plannedWorkoutKey),
          source: nextWorkout.source || '',
        },
        athleteEmail,
        clubId,
        source: 'dashboard',
      }, { to: '/', label: 'Home' }),
    });
  };

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3" data-glass="page-header">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="g-h1 m-0 break-words">
            <span className="lg:hidden">Hi {firstName}</span>
            <span className="hidden lg:inline">This week</span>
          </h1>
          <p className="g-sub g-body m-0">
            <span className="lg:hidden">{[syncTime ? `Garmin synced ${syncTime}` : '', planProgressText].filter(Boolean).join(' · ')}</span>
            <span className="hidden lg:inline">{[weekRangeLabel, planProgressText].filter(Boolean).join(' · ')}</span>
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to="/weekly" className="g-btn hidden lg:inline-flex">Weekly comparison</Link>
          <Link to="/calendar" className="g-btn g-btn-accent hidden lg:inline-flex">Open calendar</Link>
          <Link to="/profile" className="rounded-full lg:hidden" aria-label="Open profile">
            <GlassAvatar name={userDisplayName} email={authContext?.user?.email} imageUrl={userProfileImageUrl} />
          </Link>
        </div>
      </header>

      <nav aria-label="Quick views" className="g-glass g-chips self-start max-w-full">
        <Link to="/" aria-current="page" className="g-chip g-chip-sm">This week</Link>
        <Link to="/workouts?status=planned" className="g-chip g-chip-sm">Planned</Link>
        <Link to="/workouts?status=done" className="g-chip g-chip-sm">Done</Link>
      </nav>

      {showGarminAction ? (
        <GlassCard className="flex flex-col gap-3 border-[rgba(255,122,92,0.3)] sm:flex-row sm:items-center sm:justify-between" role="region" aria-label="Garmin connection">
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

      {error && dashboard ? (
        <GlassCard padding="sm" className="flex items-center justify-between gap-4" role="status">
          <p className="g-small g-sub m-0">Showing cached dashboard data. Latest refresh failed: {error}</p>
          <button type="button" onClick={() => void loadDashboard()} className="g-btn g-btn-sm shrink-0">
            Retry
          </button>
        </GlassCard>
      ) : null}

      {feedbackPromptRun ? (
        <GlassCard as="section" padding="sm" aria-labelledby="feedback-prompt-heading" className="flex min-w-0 items-center justify-between gap-3" data-testid="feedback-prompt">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 id="feedback-prompt-heading" className="g-h3 m-0">{getFeedbackPromptTitle(feedbackPromptRun)}</h2>
            <p className="g-small g-sub m-0 truncate">
              {[feedbackPromptRun.workoutName || 'Your run', feedbackPromptRun.totalDistanceKm > 0 ? `${formatDistanceValue(feedbackPromptRun.totalDistanceKm)} km` : ''].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button type="button" className="g-btn shrink-0" onClick={() => openFeedback(feedbackPromptRun)}>Rate it</button>
        </GlassCard>
      ) : null}

      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <GlassCard variant="solid" as="section" aria-labelledby="next-workout-heading" className="col-span-2 flex min-w-0 flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 id="next-workout-heading" className="g-label m-0">Next planned workout</h2>
            {nextWorkout ? <ToneBadge tone="planned">{formatRelativeWorkoutDate(nextWorkout.scheduledDate)}</ToneBadge> : null}
          </div>
          {nextWorkout ? (
            <>
              <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="g-h2 m-0 truncate">{nextWorkout.title || 'Upcoming workout'}</p>
                  {nextWorkout.targetSummary ? <p className="g-small g-sub m-0 break-words">{nextWorkout.targetSummary}</p> : null}
                </div>
                <dl className="m-0 flex gap-6">
                  {(nextWorkout.distanceMeters ?? 0) > 0 ? <div><dt className="g-label">Est. distance</dt><dd className="m-0 g-mid g-num">{formatDistanceValue((nextWorkout.distanceMeters ?? 0) / 1000)}<span className="g-unit"> km</span></dd></div> : null}
                  {nextPace ? <div><dt className="g-label">Est. pace</dt><dd className="m-0 g-mid g-num">{formatPace(nextPace).replace(/\s*\/km$/, '')}<span className="g-unit"> /km</span></dd></div> : (nextWorkout.durationSeconds ?? 0) > 0 ? <div><dt className="g-label">Est. time</dt><dd className="m-0 g-mid g-num">{formatDuration(nextWorkout.durationSeconds)}</dd></div> : null}
                </dl>
              </div>
              {stepSegments.length > 0 ? (
                <div className="flex h-9 w-full min-w-0 gap-1" role="img" aria-label={`Workout structure: ${stepSegments.map((segment) => segment.label).join(', ')}`}>
                  {stepSegments.map((segment) => (
                    <span
                      key={segment.key}
                      className="min-w-[4px] rounded-md"
                      style={{ flexGrow: segment.percent, flexBasis: 0, background: segment.kind === 'work' ? 'var(--g-partial)' : 'rgba(147,164,255,0.28)' }}
                      title={segment.label}
                    />
                  ))}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2.5">
                <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={handleOpenNextWorkout} disabled={!canOpenNextWorkout}>View plan</button>
              </div>
            </>
          ) : (
            <p className="g-small g-sub m-0">No upcoming workout.</p>
          )}
        </GlassCard>

        <GlassCard as="section" aria-labelledby="weekly-target-heading" className="col-span-1 flex min-w-0 flex-col items-center gap-3">
          <h2 id="weekly-target-heading" className="g-label m-0 self-start">Weekly Running Target</h2>
          {weeklyTarget?.hasTarget && targetKm > 0 ? (
            <Ring
              value={completedKm}
              max={targetKm}
              size={104}
              strokeWidth={10}
              label={formatDistanceValue(completedKm)}
              sub={`of ${formatDistanceValue(targetKm)} km`}
              ariaLabel={`${formatDistanceValue(completedKm)} of ${formatDistanceValue(targetKm)} kilometres, ${targetPercent ?? 0} percent`}
            />
          ) : null}
          <div className="flex w-full flex-col">
            <KeyValueRow label="Target" value={weeklyTarget?.hasTarget ? formatDistance(weeklyTarget.targetKm ?? 0) : 'Not set'} />
            <KeyValueRow label="Completed" value={formatDistance(completedKm)} />
            <KeyValueRow label="Remaining" value={weeklyTarget?.remainingKm == null ? '—' : formatDistance(weeklyTarget.remainingKm)} />
          </div>
        </GlassCard>

        <GlassCard as="section" aria-labelledby="last-activity-heading" className="col-span-1 flex min-w-0 flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="last-activity-heading" className="g-label m-0">Last activity</h2>
            {lastActivity && readExecutionStatus(lastActivity) ? <StatusBadge status={readExecutionStatus(lastActivity)!} /> : null}
          </div>
          {lastActivity ? (
            <>
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="g-h3 m-0 truncate">{lastActivity.workoutName || 'Activity'}</p>
                <p className="g-small g-muted m-0">{formatRelativeWorkoutDate(lastActivity.localDate || lastActivity.activityDate || lastActivity.date)}</p>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                {lastActivity.totalDistanceKm > 0 ? <span className="g-mid g-num">{formatDistanceValue(lastActivity.totalDistanceKm)}<span className="g-unit"> km</span></span> : null}
                {lastActivity.avgPace?.trim() ? <span className="g-num text-lg" title={AVG_PACE_LABEL}>{formatAvgPace(lastActivity.avgPace)}</span> : null}
              </div>
              <p className="g-small g-sub m-0">
                {[lastActivity.totalTimeSeconds > 0 ? formatDuration(lastActivity.totalTimeSeconds) : '', lastActivity.avgHr > 0 ? `${Math.round(lastActivity.avgHr)} bpm` : ''].filter(Boolean).join(' · ') || 'No metrics available'}
              </p>
              {canOpenLastActivity ? (
                <button type="button" onClick={handleOpenLastActivity} className="g-link mt-auto inline-flex items-center gap-1 self-start bg-transparent p-0 text-sm">
                  {lastActivity.assignedWorkoutId ? 'Open planned vs actual' : 'Open activity'}
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : null}
            </>
          ) : (
            <p className="g-small g-sub m-0">No recent activity yet.</p>
          )}
        </GlassCard>

        <GlassCard as="section" aria-labelledby="plan-week-heading" className={`${hasTrainingLoad ? 'col-span-1' : 'col-span-2 lg:col-span-1'} flex min-w-0 flex-col gap-3`}>
          <h2 id="plan-week-heading" className="g-label m-0">This week's plan</h2>
          {weekPlan.total > 0 ? (
            <>
              {weekScores.adherence || weekScores.execution ? (
                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  {weekScores.adherence ? (
                    <StatTile variant="none" label={<span title={ADHERENCE_HINT}>{ADHERENCE_LABEL}</span>} value={weekScores.adherence.value} tone={weekScores.adherence.tone} sub={weekDoneSub || undefined} />
                  ) : null}
                  {weekScores.execution ? (
                    <StatTile variant="none" label={<span title={EXECUTION_HINT}>{EXECUTION_LABEL}</span>} value={weekScores.execution.value} tone={weekScores.execution.tone} sub={`across ${weekCompliance.evaluated} ${weekCompliance.evaluated === 1 ? 'run' : 'runs'}`} />
                  ) : null}
                </div>
              ) : (
                <p className="g-small g-sub m-0">Nothing due yet · {weekPlan.total} planned</p>
              )}
              {weekCompliance.paceAccuracyPercent != null ? <ProgressBar value={weekCompliance.paceAccuracyPercent} label="Pace accuracy" valueLabel={`${weekCompliance.paceAccuracyPercent}%`} /> : null}
              {weekCompliance.distanceAccuracyPercent != null ? <ProgressBar value={weekCompliance.distanceAccuracyPercent} label="Distance accuracy" valueLabel={`${weekCompliance.distanceAccuracyPercent}%`} /> : null}
              {weekCompliance.stepsTotal ? <ProgressBar value={weekCompliance.stepsHit ?? 0} max={weekCompliance.stepsTotal} tone="partial" label="Steps hit" valueLabel={`${weekCompliance.stepsHit}/${weekCompliance.stepsTotal}`} /> : null}
            </>
          ) : (
            <p className="g-small g-sub m-0">No planned workouts this week.</p>
          )}
        </GlassCard>

        {hasTrainingLoad && trainingLoad ? <TrainingLoadCard load={trainingLoad} className="col-span-1" /> : null}

        <GlassCard as="section" aria-labelledby="recent-workouts-heading" className="col-span-2 flex min-w-0 flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <h2 id="recent-workouts-heading" className="g-label m-0">Recent workouts</h2>
            <Link to="/workouts" className="g-link text-sm">See all</Link>
          </div>
          {recentWorkouts.length > 0 ? (
            <ul className="g-list m-0 list-none p-0">
              {recentWorkouts.map((workout) => {
                const status = readExecutionStatus(workout);
                return (
                  <li key={workout.activityId}>
                    <button type="button" onClick={() => openActivity(workout)} className="flex w-full min-w-0 items-center gap-3 bg-transparent py-2.5 text-left text-inherit">
                      <span className="hidden w-28 shrink-0 sm:block">{status ? <StatusBadge status={status} /> : null}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">{workout.workoutName || 'Activity'}</span>
                      <span className="g-small g-muted hidden w-20 shrink-0 text-right md:block">{formatRelativeWorkoutDate(workout.localDate || workout.activityDate || workout.date)}</span>
                      <span className="g-num w-16 shrink-0 text-right text-sm">{workout.totalDistanceKm > 0 ? `${formatDistanceValue(workout.totalDistanceKm)} km` : EMPTY_METRIC}</span>
                      <span className="g-num hidden w-20 shrink-0 text-right text-sm sm:block" title={AVG_PACE_LABEL}>{formatAvgPace(workout.avgPace)}</span>
                      <span className="shrink-0 sm:hidden">{status ? <StatusBadge status={status} /> : null}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="g-small g-sub m-0">No synced runs yet.</p>
          )}
        </GlassCard>

        <GlassCard as="section" aria-labelledby="week-by-day-heading" className="col-span-2 flex min-w-0 flex-col gap-4">
          <h2 id="week-by-day-heading" className="g-label m-0">This week by day</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="min-w-0"><p className="g-small g-muted m-0">Weekly distance</p><p className={`m-0 ${HOME_METRIC_VALUE_CLASS}`}>{formatDistance(weeklyTotals.totalDistanceKm)}</p></div>
            <div className="min-w-0"><p className="g-small g-muted m-0">Weekly time</p><p className={`m-0 ${HOME_METRIC_VALUE_CLASS}`}>{formatTotalDuration(weeklyTotals.totalTimeSeconds)}</p></div>
            <div className="min-w-0"><p className="g-small g-muted m-0">Weekly runs</p><p className={`m-0 ${HOME_METRIC_VALUE_CLASS}`}>{weeklyTotals.totalRuns}</p></div>
          </div>
          <WeeklyMileageChart points={dashboard.weeklyMileage} />
          {weekChangeItems.length > 0 ? (
            <p className="g-small g-sub m-0 flex flex-wrap gap-x-4 gap-y-1" data-testid="week-change-row">
              <span className="g-muted">vs last week</span>
              {weekChangeItems.map((item) => (
                <span key={item.key}>{item.label} <span className="g-num font-medium text-g-text">{item.value}</span></span>
              ))}
            </p>
          ) : null}
          <p className="g-small g-muted m-0">Sunday-Saturday</p>
        </GlassCard>

        <GlassCard as="section" aria-labelledby="next-goal-heading" className="col-span-2 flex min-w-0 flex-col gap-2 lg:col-span-1">
          <h2 id="next-goal-heading" className="g-label m-0">Next goal</h2>
          {hasGoal ? (
            <>
              <p className="g-h3 m-0">{goal.name || 'Untitled goal'}</p>
              {goal.targetTime ? <p className="g-small g-sub m-0">Target: <span className="g-num">{goal.targetTime}</span></p> : null}
              {goal.date ? <p className="g-small g-muted m-0">Date: {formatAppDate(goal.date)}</p> : null}
              {goalCountdownText ? (
                <p className="g-small g-num m-0 max-w-full truncate text-g-accent" title={goalCountdownText}>
                  Countdown: {goalCountdownText}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <p className="g-small g-sub m-0">Set your next goal in Profile.</p>
              <Link to="/profile" className="g-link self-start text-sm">Open Profile</Link>
            </>
          )}
        </GlassCard>

        <GlassCard as="section" aria-labelledby="personal-bests-heading" className="col-span-2 flex min-w-0 flex-col gap-2 lg:col-span-1">
          <div className="flex items-center justify-between gap-3">
            <h2 id="personal-bests-heading" className="g-label m-0">Personal bests</h2>
            <Trophy aria-hidden="true" className="h-4 w-4 text-partial" />
          </div>
          {hasAnyPersonalBest ? (
            <div className="flex flex-col">
              {personalBestRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 border-b border-[var(--g-hair-soft)] py-2 last:border-0">
                  <p className="g-small g-sub m-0">{row.label}</p>
                  <p className={`m-0 shrink-0 ${HOME_PERSONAL_BEST_VALUE_CLASS}`}>{row.value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="g-small g-sub m-0">No personal bests set yet.</p>
          )}
        </GlassCard>
      </div>
    </div>
  );
}

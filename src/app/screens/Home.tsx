import { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, CalendarClock, Clock, PersonStanding, Route, Target, Trophy } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { WeeklyMileageChart } from '../components/home/WeeklyMileageChart';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';
import type {
  AthleteWorkoutListItemDto,
  DashboardRange,
  HomeDashboardDto, WeeklyRunningTargetDto,
  MyGoalDto,
  MyProfileDto,
  WorkoutSummaryListItemDto,
} from '../api/contracts';
import { fetchAthleteWorkouts, fetchHomeDashboard, fetchMyGoal, fetchMyProfile, fetchMyWeeklyRunningTarget } from '../api/runcompare';
import { toApiError } from '../api/client';
import { LoadingState } from '../components/LoadingState';
import { getIconSemanticClass } from '../design/iconSemantics';
import { hasCoachWorkspace, isGlobalOwner, useSession } from '../session-provider';
import { formatAppDate, formatDistance, formatDuration, formatPaceText, formatUserRole } from '../utils/formatters';
import { navigateToGarminConnection, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { buildWeekChangeItems } from '../utils/homeWeek';
import { withBackNavigation } from '../navigation/backNavigation';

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

const HOME_METRIC_VALUE_CLASS = 'text-lg font-semibold tabular-nums text-white';
const HOME_PERSONAL_BEST_VALUE_CLASS = 'text-base font-semibold tabular-nums text-zinc-100';

const EMPTY_GOAL: AthleteGoal = {
  name: '',
  date: '',
  targetTime: '',
};

function toLocalDayKey(value: Date | string | null | undefined) {
  if (!value) return '';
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

  if (workoutKey && workoutKey === todayKey) return 'Today';
  if (workoutKey && workoutKey === toLocalDayKey(tomorrow)) return 'Tomorrow';
  return formatAppDate(value) || 'Date unavailable';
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
      return status === 'scheduled' && scheduledKey && scheduledKey >= todayKey;
    })
    .sort((left, right) => toLocalDayKey(left.scheduledDate).localeCompare(toLocalDayKey(right.scheduledDate)))[0] ?? null;
}

function joinMetricParts(parts: Array<string | null | undefined>) {
  return parts
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' · ');
}

function formatTotalDuration(totalSeconds: number | null | undefined) {
  return formatDuration(totalSeconds != null && totalSeconds > 0 ? totalSeconds : 0);
}

function formatActivityPace(value: string | null | undefined) {
  return (value || '').trim() ? formatPaceText(value) : '';
}

function formatEstimatedWorkout(workout: AthleteWorkoutListItemDto) {
  const parts = [
    workout.distanceMeters && workout.distanceMeters > 0 ? formatDistance(workout.distanceMeters / 1000) : '',
    workout.durationSeconds && workout.durationSeconds > 0 ? formatDuration(workout.durationSeconds) : '',
  ];
  const body = joinMetricParts(parts);
  return body ? `Estimated ${body}` : 'Estimated details unavailable';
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

export function Home() {
  const navigate = useNavigate();
  const { athleteEmail, authContext, garmin } = useSession();
  const [dashboard, setDashboard] = useState<HomeDashboardDto | null>(null);
  const [weeklyTarget, setWeeklyTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [athleteWorkouts, setAthleteWorkouts] = useState<AthleteWorkoutListItemDto[]>([]);
  const [profile, setProfile] = useState<MyProfileDto | null>(null);
  const [goal, setGoal] = useState<AthleteGoal>(EMPTY_GOAL);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [goalNow, setGoalNow] = useState(() => Date.now());

  const userDisplayName = authContext?.user?.fullName || authContext?.user?.displayName || 'Athlete';
  const userRole = authContext?.role || '';
  const userRoleLabel = formatUserRole(userRole, '');
  const normalizedRole = userRole.trim().toLowerCase();
  const isAthlete = normalizedRole === 'athlete';
  const canUseCoachWorkspace = hasCoachWorkspace(authContext);
  const canUseOwnerWorkspace = isGlobalOwner(authContext);
  const userProfileImageUrl = authContext?.user?.profileImageUrl?.trim() || '';
  const avatarInitials = useMemo(() => {
    const source = userDisplayName || authContext?.user?.email || 'U';
    return source
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U';
  }, [authContext?.user?.email, userDisplayName]);

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [userProfileImageUrl]);

  useEffect(() => {
    setDashboard(null);
    setWeeklyTarget(null);
    setAthleteWorkouts([]);
    setProfile(null);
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
      const [nextDashboard, athleteWorkoutResponse, goalResponse, profileResponse, targetResponse] = await Promise.all([
        fetchHomeDashboard(athleteEmail, 'this-week' as DashboardRange),
        fetchAthleteWorkouts().catch(() => ({ items: [] as AthleteWorkoutListItemDto[] })),
        fetchMyGoal().catch(() => null),
        fetchMyProfile().catch(() => null),
        fetchMyWeeklyRunningTarget().catch(() => null),
      ]);
      const nextGoal = normalizeGoalDto(goalResponse);
      setDashboard(nextDashboard);
      setAthleteWorkouts(athleteWorkoutResponse.items);
      setProfile(profileResponse);
      setWeeklyTarget(targetResponse);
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

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  if (!isAthlete) {
    return (
      <div className="app-screen bg-black text-white">
        <div className="app-content px-4 pt-safe pt-8 pb-6 space-y-6">
          <Card className="border-zinc-800 bg-zinc-950 p-6">
            <h1 className="text-xl font-semibold text-zinc-100">Coach workspace ready</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Your home route is using coach context, so it will not request an athlete dashboard unless an athlete is selected explicitly.
            </p>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {canUseCoachWorkspace ? (
                <Link
                  to="/coach"
                  className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-3 text-sm font-medium text-cyan-100 transition hover:bg-cyan-500/15"
                >
                  Open Coach Workspace
                </Link>
              ) : null}
              {canUseOwnerWorkspace ? (
                <Link
                  to="/owner"
                  className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm font-medium text-zinc-100 transition hover:bg-zinc-800"
                >
                  Open Owner Dashboard
                </Link>
              ) : null}
              <Link
                to="/profile"
                className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm font-medium text-zinc-200 transition hover:bg-zinc-800"
              >
                Open Profile
              </Link>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (!athleteEmail) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-950 border-zinc-800 max-w-md w-full">
          <h1 className="text-xl font-semibold mb-2">No athlete email found</h1>
          <p className="text-sm text-zinc-400">Complete the login flow first so the dashboard can load local workout data.</p>
        </Card>
      </div>
    );
  }

  if (loading && !dashboard) {
    return <LoadingState cardClassName="border-zinc-800 bg-zinc-950" />;
  }

  if (error && !dashboard) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center px-6">
        <Card className="p-6 bg-zinc-950 border-zinc-800 max-w-md w-full">
          <h1 className="text-xl font-semibold mb-2">Could not load dashboard</h1>
          <p className="text-sm text-zinc-400 mb-4">{error}</p>
          <button type="button" onClick={() => void loadDashboard()} className="px-4 py-2 rounded-lg bg-cyan-500 text-black font-medium">
            Try again
          </button>
        </Card>
      </div>
    );
  }

  if (!dashboard) {
    return null;
  }

  const garminConnectionUi = resolveGarminConnectionUi(garmin, dashboard.sync.connected);
  const showGarminAction = garminConnectionUi.kind !== 'connected';
  const lastActivity = pickLastActivity(dashboard.recentWorkouts);
  const nextWorkout = pickNextWorkout(athleteWorkouts);
  const weeklyTotals = dashboard.currentPeriod;
  const personalBestRows = getPersonalBestRows(profile);
  const hasAnyPersonalBest = personalBestRows.some((row) => row.value !== '—');
  const hasGoal = Boolean(goal.name || goal.date || goal.targetTime);
  const goalCountdown = buildGoalCountdown(goal.date, new Date(goalNow));
  const goalCountdownText = formatGoalCountdownText(goalCountdown);
  const lastActivityMetrics = lastActivity
    ? joinMetricParts([
        lastActivity.totalTimeSeconds > 0 ? formatDuration(lastActivity.totalTimeSeconds) : '',
        lastActivity.totalDistanceKm > 0 ? formatDistance(lastActivity.totalDistanceKm) : '',
        formatActivityPace(lastActivity.avgPace),
        lastActivity.avgHr > 0 ? `${Math.round(lastActivity.avgHr)} bpm` : '',
      ])
    : '';
  const weekChangeItems = buildWeekChangeItems(dashboard.changes, weeklyTotals.totalRuns);

  const canOpenLastActivity = Boolean(lastActivity?.activityId);
  const canOpenNextWorkout = Boolean(nextWorkout?.assignedWorkoutId && athleteEmail);

  const handleOpenLastActivity = () => {
    if (!lastActivity?.activityId) {
      return;
    }

    navigate(`/workout/${lastActivity.activityId}`, {
      state: withBackNavigation({
        workoutTitle: lastActivity.workoutName || 'Activity',
        source: 'dashboard',
      }, { to: '/', label: 'Home' }),
    });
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
        clubId: authContext?.club?.clubId?.trim() || '',
        source: 'dashboard',
      }, { to: '/', label: 'Home' }),
    });
  };

  const handleCardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, onActivate: () => void) => {
    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    onActivate();
  };

  return (
    <div className="app-screen bg-black text-white">
      <div className="app-content space-y-5 px-4 pb-28 pt-safe pt-8">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar className="h-[4.5rem] w-[4.5rem] shrink-0 border border-zinc-700/80 shadow-sm shadow-black/10">
              {userProfileImageUrl && !avatarLoadFailed ? (
                <AvatarImage
                  src={userProfileImageUrl}
                  alt={`${userDisplayName} profile`}
                  onError={() => setAvatarLoadFailed(true)}
                  className="object-cover"
                />
              ) : null}
              <AvatarFallback className="rounded-full bg-zinc-800 text-lg font-semibold text-zinc-100">{avatarInitials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 space-y-0.5">
              <p className="truncate text-xs font-medium tracking-wide text-zinc-500">{getGreeting()}</p>
              <h1 className="truncate text-lg font-semibold leading-tight text-zinc-100 md:text-xl">{userDisplayName}</h1>
              {userRoleLabel ? <p className="truncate text-sm text-zinc-500">{userRoleLabel}</p> : null}
            </div>
          </div>
        </div>

        {showGarminAction ? (
          <Card className="border-red-500/20 bg-red-500/10 p-4">
            <h3 className="font-semibold text-red-100">{garminConnectionUi.homeTitle}</h3>
            <p className="mt-1 text-sm text-zinc-300">{garminConnectionUi.description}</p>
            <button
              type="button"
              onClick={() => navigateToGarminConnection(navigate)}
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-blue-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 sm:w-auto"
            >
              {garminConnectionUi.actionLabel}
            </button>
          </Card>
        ) : null}

        {error && dashboard ? (
          <Card className="flex items-center justify-between gap-4 border-red-500/20 bg-red-500/10 p-4">
            <p className="text-sm text-zinc-300">Showing cached dashboard data. Latest refresh failed: {error}</p>
            <button type="button" onClick={() => void loadDashboard()} className="text-sm font-medium text-red-300 hover:text-white">
              Retry
            </button>
          </Card>
        ) : null}

        <Card className="gap-0 border-zinc-800 bg-zinc-950 p-4">
          <div className="mb-2 flex items-center gap-2">
            <Target className={`h-4 w-4 ${getIconSemanticClass('insight')}`} />
            <span className="text-xs font-medium text-zinc-500">Next Goal</span>
          </div>

          {hasGoal ? (
            <div className="space-y-2">
              <p className="text-lg font-semibold text-white">{goal.name || 'Untitled goal'}</p>
              {goal.targetTime ? <p className="text-sm text-zinc-300">Target: {goal.targetTime}</p> : null}
              {goal.date ? <p className="text-sm text-zinc-400">Date: {formatAppDate(goal.date)}</p> : null}
              {goalCountdownText ? (
                <p className="max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-xs text-zinc-400 sm:text-sm" title={goalCountdownText}>
                  Countdown: {goalCountdownText}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2 text-sm text-zinc-400">
              <p>Set your next goal in Profile.</p>
              <Link to="/profile" className="inline-flex text-xs font-medium text-cyan-300 hover:text-cyan-100">
                Open Profile
              </Link>
            </div>
          )}
        </Card>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Card
            className={`min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-4 transition-colors ${
              canOpenLastActivity ? 'cursor-pointer hover:border-zinc-700 hover:bg-zinc-900/80 focus-within:border-zinc-700' : ''
            }`}
          >
            <div
              role={canOpenLastActivity ? 'button' : undefined}
              tabIndex={canOpenLastActivity ? 0 : undefined}
              onClick={canOpenLastActivity ? handleOpenLastActivity : undefined}
              onKeyDown={canOpenLastActivity ? (event) => handleCardKeyDown(event, handleOpenLastActivity) : undefined}
              className="min-w-0 outline-none"
            >
            <div className="mb-2 flex items-center gap-2">
              <CalendarClock className={`h-4 w-4 ${getIconSemanticClass('date')}`} />
              <span className="text-xs font-medium text-zinc-500">Last Activity</span>
            </div>
            {lastActivity ? (
              <div className="min-w-0 space-y-2">
                <p className="truncate text-base font-semibold text-white">{lastActivity.workoutName || 'Activity'}</p>
                <p className="break-words text-sm text-zinc-300">{lastActivityMetrics || 'No metrics available'}</p>
              </div>
            ) : (
              <p className="text-sm text-zinc-400">No recent activity yet.</p>
            )}
            </div>
          </Card>

          <Card
            className={`min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-4 transition-colors ${
              canOpenNextWorkout ? 'cursor-pointer hover:border-zinc-700 hover:bg-zinc-900/80 focus-within:border-zinc-700' : ''
            }`}
          >
            <div
              role={canOpenNextWorkout ? 'button' : undefined}
              tabIndex={canOpenNextWorkout ? 0 : undefined}
              onClick={canOpenNextWorkout ? handleOpenNextWorkout : undefined}
              onKeyDown={canOpenNextWorkout ? (event) => handleCardKeyDown(event, handleOpenNextWorkout) : undefined}
              className="min-w-0 outline-none"
            >
            <div className="mb-2 flex items-center gap-2">
              <PersonStanding className="h-5 w-5 text-cyan-300" />
              <span className="text-xs font-medium text-zinc-500">Next Workout</span>
            </div>
            {nextWorkout ? (
              <div className="min-w-0 space-y-2">
                <p className="truncate text-base font-semibold text-white">{nextWorkout.title || 'Upcoming workout'}</p>
                <p className="text-sm text-zinc-400">{formatRelativeWorkoutDate(nextWorkout.scheduledDate)}</p>
                <p className="break-words text-sm text-zinc-300">{formatEstimatedWorkout(nextWorkout)}</p>
              </div>
            ) : (
              <p className="text-sm text-zinc-400">No upcoming workout.</p>
            )}
            </div>
          </Card>
        </div>

        <Card className="gap-0 border-zinc-800 bg-zinc-950 p-4">
          <div className="mb-3 flex items-center gap-2">
            <Target className={`h-4 w-4 ${getIconSemanticClass('distance')}`} />
            <span className="text-xs font-medium text-zinc-500">Weekly Running Target</span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><p className="text-xs text-zinc-500">Target</p><p className="mt-1 font-semibold">{weeklyTarget?.hasTarget ? formatDistance(weeklyTarget.targetKm ?? 0) : 'Not set'}</p></div>
            <div><p className="text-xs text-zinc-500">Completed</p><p className="mt-1 font-semibold">{formatDistance(weeklyTarget?.completedKm ?? weeklyTotals.totalDistanceKm)}</p></div>
            <div><p className="text-xs text-zinc-500">Remaining</p><p className="mt-1 font-semibold">{weeklyTarget?.remainingKm == null ? '—' : formatDistance(weeklyTarget.remainingKm)}</p></div>
          </div>
          <p className="mt-3 text-xs text-zinc-500">Sunday-Saturday</p>
        </Card>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <Card className="min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Route className={`h-4 w-4 ${getIconSemanticClass('distance')}`} />
              <span className="text-xs font-medium text-zinc-500">Weekly Distance</span>
            </div>
            <p className={HOME_METRIC_VALUE_CLASS}>{formatDistance(weeklyTotals.totalDistanceKm)}</p>
            <p className="mt-1 text-xs text-zinc-500">Sunday-Saturday</p>
          </Card>

          <Card className="min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Clock className={`h-4 w-4 ${getIconSemanticClass('duration')}`} />
              <span className="text-xs font-medium text-zinc-500">Weekly Time</span>
            </div>
            <p className={HOME_METRIC_VALUE_CLASS}>{formatTotalDuration(weeklyTotals.totalTimeSeconds)}</p>
          </Card>

          <Card className="min-w-0 gap-0 border-zinc-800 bg-zinc-950 p-4">
            <div className="mb-2 flex items-center gap-2">
              <Activity className={`h-4 w-4 ${getIconSemanticClass('insight')}`} />
              <span className="text-xs font-medium text-zinc-500">Weekly Runs</span>
            </div>
            <p className={HOME_METRIC_VALUE_CLASS}>{weeklyTotals.totalRuns}</p>
          </Card>
        </div>

        <Card className="gap-0 border-zinc-800 bg-zinc-950 p-4">
          <div className="mb-3 flex items-center gap-2">
            <BarChart3 className={`h-4 w-4 ${getIconSemanticClass('distance')}`} />
            <span className="text-xs font-medium text-zinc-500">This Week by Day</span>
          </div>
          <WeeklyMileageChart points={dashboard.weeklyMileage} />
          {weekChangeItems.length > 0 ? (
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400" data-testid="week-change-row">
              <span className="text-zinc-500">vs last week</span>
              {weekChangeItems.map((item) => (
                <span key={item.key}>{item.label} <span className="font-medium tabular-nums text-zinc-200">{item.value}</span></span>
              ))}
            </p>
          ) : null}
        </Card>

        <Card className="gap-0 border-zinc-800 bg-zinc-950 p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-medium text-zinc-500">Personal Bests</span>
            </div>
            {hasAnyPersonalBest && (
              <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-600">PB</span>
            )}
          </div>
          {hasAnyPersonalBest ? (
            <div className="divide-y divide-zinc-800/80">
              {personalBestRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0">
                  <p className="text-sm text-zinc-400">{row.label}</p>
                  <p className={`shrink-0 ${HOME_PERSONAL_BEST_VALUE_CLASS}`}>{row.value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-zinc-400">No personal bests set yet.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

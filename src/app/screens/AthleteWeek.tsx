import { ChevronLeft, ChevronRight, MoonStar } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import type { AthleteWorkoutListItemDto, MyGoalDto, WeeklyRunningTargetDto, WorkoutSummaryListItemDto } from '../api/contracts';
import type { AssignedWorkout } from '../api/planning-contracts';
import { fetchAthleteWorkouts, fetchMyGoal, fetchMyWeeklyRunningTarget, fetchWorkouts } from '../api/runcompare';
import { GlassEmptyState, GlassErrorState, GlassSkeleton, PageHeader, ToneBadge } from '../components/glass';
import { isKeySession } from '../components/planning/key-session';
import { cn } from '../components/ui/utils';
import { WeekEntryCard } from '../components/week/WeekEntryCard';
import { WeekHero, type WeekKeySession } from '../components/week/WeekHero';
import { t } from '../i18n/i18n.ts';
import { withBackNavigation } from '../navigation/backNavigation';
import { useSession } from '../session-provider';
import {
  buildAthleteWeek,
  buildWeekGoal,
  formatShortDay,
  formatWeekRange,
  formatWeekTitle,
  formatWeekdayName,
  pickAnchorDay,
  plannedIdsForDetails,
  readWeekParam,
  addDaysToKey,
  weekOffset,
  weekStartKey,
  type WeekEntry,
} from '../utils/athleteWeek';
import { toTodayKey } from '../utils/homeToday';

const BACK_TARGET_LABEL = 'My week';

function WeekSkeleton() {
  return (
    <div className="flex min-w-0 flex-col gap-4" role="status" aria-busy="true" aria-label={t('Loading your week...')} data-testid="week-skeleton">
      <div className="g-glass g-card flex flex-col gap-4 p-5">
        <GlassSkeleton height={12} width="30%" />
        <GlassSkeleton height={28} width="70%" />
        <div className="grid grid-cols-3 gap-2.5">
          <GlassSkeleton height={62} />
          <GlassSkeleton height={62} />
          <GlassSkeleton height={62} />
        </div>
      </div>
      {[0, 1, 2].map((index) => (
        <div key={index} className="flex flex-col gap-2.5">
          <GlassSkeleton height={14} width="35%" />
          <GlassSkeleton height={118} />
        </div>
      ))}
    </div>
  );
}

export function AthleteWeek() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const todayKey = toTodayKey(new Date());
  const weekStart = readWeekParam(searchParams.get('week'), todayKey);
  const offset = weekOffset(weekStart, todayKey);

  const [planned, setPlanned] = useState<AthleteWorkoutListItemDto[]>([]);
  const [runs, setRuns] = useState<WorkoutSummaryListItemDto[]>([]);
  const [loadedWeek, setLoadedWeek] = useState('');
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [target, setTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [goal, setGoal] = useState<MyGoalDto | null>(null);
  const [details, setDetails] = useState<Record<string, AssignedWorkout>>({});
  const scrolledFor = useRef('');

  const loading = Boolean(athleteEmail && isAthlete && !error && loadedWeek !== weekStart);

  // The week's plan and runs. A new week clears the old rows first so they never flash under a new title.
  useEffect(() => {
    if (!athleteEmail || !isAthlete) return undefined;
    let cancelled = false;
    const weekEnd = addDaysToKey(weekStart, 6);
    // One spare day each side: a run late on Saturday can land on the next local day.
    const range = { dateFrom: addDaysToKey(weekStart, -1), dateTo: addDaysToKey(weekEnd, 1) };
    setError('');
    Promise.all([fetchAthleteWorkouts(range), fetchWorkouts({ athleteEmail, ...range })])
      .then(([plannedResponse, runsResponse]) => {
        if (cancelled) return;
        setPlanned(plannedResponse.items);
        setRuns(runsResponse.items);
        setLoadedWeek(weekStart);
      })
      .catch((err) => {
        if (cancelled) return;
        setPlanned([]);
        setRuns([]);
        setError(toApiError(err).message);
      });
    return () => { cancelled = true; };
  }, [athleteEmail, isAthlete, weekStart, reloadToken]);

  // Target and goal only decorate the hero: a failure leaves them out.
  useEffect(() => {
    if (!athleteEmail || !isAthlete) return undefined;
    let cancelled = false;
    fetchMyWeeklyRunningTarget().then((value) => { if (!cancelled) setTarget(value); }).catch(() => undefined);
    fetchMyGoal().then((value) => { if (!cancelled) setGoal(value); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [athleteEmail, isAthlete]);

  const week = useMemo(
    () => (loadedWeek === weekStart ? buildAthleteWeek({ weekStart, todayKey, planned, runs }) : null),
    [loadedWeek, weekStart, todayKey, planned, runs],
  );

  // Structure, paces and notes need the planned-workout detail: fetched per workout, shown as they arrive.
  const detailIds = useMemo(() => (week ? plannedIdsForDetails(week) : []), [week]);
  useEffect(() => {
    if (!clubId || !athleteEmail || detailIds.length === 0) return undefined;
    let cancelled = false;
    detailIds.forEach((id) => {
      getAthletePlannedWorkoutDetail(id, { clubId, athleteEmail })
        .then((detail) => { if (!cancelled) setDetails((current) => ({ ...current, [id]: detail })); })
        .catch(() => undefined);
    });
    return () => { cancelled = true; };
  }, [athleteEmail, clubId, detailIds]);

  // "Today" anchor: once per shown week, bring today's card into view.
  const jumpToDay = useCallback((dayKey: string, smooth = true) => {
    const node = document.getElementById(`week-day-${dayKey}`);
    if (!node) return;
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ block: 'start', behavior: smooth && !reduce ? 'smooth' : 'auto' });
  }, []);
  useEffect(() => {
    if (!week || scrolledFor.current === week.weekStart) return;
    scrolledFor.current = week.weekStart;
    const anchor = pickAnchorDay(week);
    if (anchor && week.hasAnything) window.requestAnimationFrame(() => jumpToDay(anchor, false));
  }, [week, jumpToDay]);

  const keySessions = useMemo<WeekKeySession[]>(() => {
    if (!week) return [];
    return week.days.flatMap((day) => day.entries
      .filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled' && isKeySession(details[entry.assignedWorkoutId]))
      .map((entry) => ({ id: entry.id, title: entry.title, dayKey: day.dayKey, dayLabel: formatWeekdayName(day.dayKey) })));
  }, [week, details]);

  const goalInfo = useMemo(() => buildWeekGoal(goal?.goalName, goal?.goalDate, todayKey), [goal, todayKey]);

  const setWeek = (nextStart: string) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (nextStart === weekStartKey(todayKey)) next.delete('week');
      else next.set('week', nextStart);
      return next;
    }, { replace: true });
  };

  const backTarget = { to: `/week${location.search}`, label: BACK_TARGET_LABEL };

  const openPlan = (entry: WeekEntry) => {
    if (!entry.assignedWorkoutId) return;
    navigate(`/workouts/scheduled/${entry.assignedWorkoutId}`, {
      state: withBackNavigation({
        preview: {
          id: entry.id,
          title: entry.title,
          date: entry.dayKey,
          status: entry.actual ? 'completed' : 'scheduled',
          type: entry.actual ? 'activity' : 'planned',
          distanceMeters: entry.plannedKm ? entry.plannedKm * 1000 : null,
          durationSeconds: entry.plannedSeconds,
          avgPace: entry.actual?.pace || '',
          avgHr: null,
          targetSummary: entry.targetSummary,
          activityId: entry.actual?.activityId ?? null,
          assignedWorkoutId: entry.assignedWorkoutId,
          plannedWorkoutKey: null,
          comparisonAvailable: false,
          source: 'calendar',
        },
        clubId,
        athleteEmail,
        source: 'calendar',
      }, backTarget),
    });
  };

  const openRun = (entry: WeekEntry, activityId?: string) => {
    const targetId = activityId || entry.actual?.activityId;
    if (!targetId) return;
    navigate(`/workout/${targetId}`, {
      state: withBackNavigation({
        workoutTitle: entry.title,
        comparisonAvailable: false,
        plannedWorkoutKey: null,
        athleteEmail,
        clubId,
        source: 'calendar',
      }, backTarget),
    });
  };

  if (!athleteEmail || !isAthlete) {
    return (
      <div className="flex min-w-0 flex-col px-4 pt-safe pt-8 pb-8 lg:p-0">
        <GlassEmptyState
          title={t('My week is available for athlete accounts')}
          description={t('Open this page from an athlete session to see your weekly plan.')}
        />
      </div>
    );
  }

  const thisWeekStart = weekStartKey(todayKey);

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-4 px-4 pt-safe pt-6 pb-10 lg:gap-5 lg:p-0" data-screen="athlete-week">
      <PageHeader
        title={t('My week')}
        subtitle={t('What is waiting for you this week')}
        actions={(
          <div className="flex items-center gap-2" role="group" aria-label={t('Choose a week')}>
            <button type="button" className="g-icon-btn" onClick={() => setWeek(addDaysToKey(weekStart, -7))} aria-label={t('Previous week')}>
              <ChevronRight className="rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
            </button>
            <div className="flex min-w-[8.5rem] flex-col items-center leading-tight" aria-live="polite">
              <span className="g-body font-semibold">{formatWeekTitle(weekStart, todayKey)}</span>
              <span className="g-small g-muted"><bdi dir="ltr">{formatWeekRange(weekStart)}</bdi></span>
            </div>
            <button type="button" className="g-icon-btn" onClick={() => setWeek(addDaysToKey(weekStart, 7))} aria-label={t('Next week')}>
              <ChevronLeft className="rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
            </button>
            {weekStart !== thisWeekStart ? (
              <button type="button" className="g-btn g-btn-sm" onClick={() => setWeek(thisWeekStart)}>{t('This week')}</button>
            ) : null}
          </div>
        )}
      />

      {error ? (
        <GlassErrorState variant="inline" description={error} onRetry={() => setReloadToken((value) => value + 1)} />
      ) : null}

      {loading ? <WeekSkeleton /> : null}

      {week ? (
        <>
          <WeekHero
            week={week}
            todayKey={todayKey}
            offset={offset}
            targetKm={target?.hasTarget ? target.targetKm : null}
            goal={goalInfo}
            keySessions={keySessions}
            onJumpToDay={jumpToDay}
          />

          {!week.hasAnything ? (
            <GlassEmptyState
              icon={<MoonStar />}
              title={t('Your coach has not planned this week yet')}
              description={t('When a plan arrives it will show up here, day by day. Until then, any run you do is recorded in your calendar.')}
              action={<Link to="/calendar" className="g-btn g-btn-accent">{t('Open the calendar')}</Link>}
            />
          ) : (
            <ol className="m-0 flex list-none min-w-0 flex-col p-0" data-testid="week-timeline" aria-label={t('Day by day')}>
              {week.days.map((day) => (
                <li
                  key={day.dayKey}
                  id={`week-day-${day.dayKey}`}
                  className="relative flex min-w-0 scroll-mt-4 flex-col gap-2.5 pb-5 ps-7 last:pb-0"
                  data-testid="week-day"
                  data-day={day.dayKey}
                  aria-current={day.isToday ? 'date' : undefined}
                >
                  <span aria-hidden="true" className="absolute inset-y-0 start-[7px] w-px bg-g-hair" />
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute start-0 top-[3px] h-[15px] w-[15px] rounded-full border-2',
                      day.isToday ? 'border-[var(--g-accent)] bg-[var(--g-accent)]' : day.isRest ? 'border-g-hair bg-g-bg' : 'border-planned bg-g-bg',
                    )}
                  />
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h2 className={cn('g-h3 m-0', day.isToday && 'text-g-accent')}>{formatWeekdayName(day.dayKey)}</h2>
                    <span className="g-small g-muted"><bdi dir="ltr">{formatShortDay(day.dayKey)}</bdi></span>
                    {day.isToday ? <ToneBadge tone="brand">{t('Today')}</ToneBadge> : null}
                  </div>

                  {day.isRest ? (
                    <p className="g-small g-muted m-0 inline-flex items-center gap-2" data-testid="week-rest-day">
                      <MoonStar aria-hidden="true" className="h-4 w-4" />
                      {t('Rest day')}
                    </p>
                  ) : (
                    day.entries.map((entry) => (
                      <WeekEntryCard
                        key={entry.id}
                        entry={entry}
                        detail={entry.assignedWorkoutId ? details[entry.assignedWorkoutId] : undefined}
                        onOpenPlan={openPlan}
                        onOpenRun={openRun}
                      />
                    ))
                  )}
                </li>
              ))}
            </ol>
          )}

          <p className="g-small g-muted m-0 text-center">
            <Link to="/calendar" className="g-link">{t('Calendar')}</Link>
            <span aria-hidden="true"> · </span>
            <Link to="/weekly" className="g-link">{t('Weekly comparison')}</Link>
          </p>
        </>
      ) : null}
    </div>
  );
}

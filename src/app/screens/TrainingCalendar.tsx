import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import type { AthleteWorkoutListItemDto, MyGoalDto, WeeklyRunningTargetDto, WorkoutSummaryListItemDto } from '../api/contracts';
import type { AssignedWorkout } from '../api/planning-contracts';
import { fetchAthleteWorkouts, fetchMyGoal, fetchMyWeeklyRunningTarget, fetchWorkouts } from '../api/runcompare';
import { DateNavigator, GlassEmptyState, GlassErrorState, GlassLoadingState, PageHeader, SegmentedControl } from '../components/glass';
import {
  addDays,
  buildCalendarRangeGrid,
  getMonthLabel,
  getRangeLabel,
  toDayKey,
} from '../components/training-calendar/calendar-utils';
import {
  getCalendarAnchor,
  getCalendarFetchKey,
  getCalendarFetchWindow,
  readCalendarUrlState,
  stepCalendarDate,
  writeCalendarUrlState,
  type CalendarUrlState,
} from '../components/training-calendar/calendar-url-state';
import { buildRangeWeeks, findDay, findWeekOfDay } from '../components/training-calendar/calendar-week-model';
import { CalendarDayPanel, WeekSummary } from '../components/training-calendar/CalendarDayPanel';
import { CalendarWeekList } from '../components/training-calendar/CalendarWeekList';
import { TrainingCalendarGrid } from '../components/training-calendar/TrainingCalendarGrid';
import type { CalendarViewMode } from '../components/training-calendar/types';
import { useSession } from '../session-provider';
import { withBackNavigation } from '../navigation/backNavigation';
import { t, tk } from '../i18n/i18n.ts';
import { withCurrentSearch } from '../utils/urlState';
import { CalendarEventsPanel } from '../components/calendar-events/CalendarEventsPanel';
import { useCalendarEvents } from '../components/calendar-events/useCalendarEvents';
import { groupEventsByDay } from '../components/calendar-events/calendar-events';
import { GlassCard } from '../components/glass';
import { buildWeekGoal, type WeekEntry } from '../utils/athleteWeek';

const VIEW_OPTIONS = [
  { value: 'week', label: tk('Week') },
  { value: 'month', label: tk('Month') },
] as const;

type LoadedRange = { planned: AthleteWorkoutListItemDto[]; runs: WorkoutSummaryListItemDto[] };

function getLocalTodayKey() {
  return toDayKey(new Date());
}

/**
 * "לוח": the athlete's week and month in one screen. Week = a vertical day axis, each day a row with its
 * workouts and status, plus a week summary ("21 of 48 km"). Month = a grid with a dot per workout; tapping
 * a day opens it below the grid (a side column on desktop), the same way the week opens its selected day.
 */
export function TrainingCalendar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const todayKey = getLocalTodayKey();
  // View and selected day live in the URL (/calendar?date=2026-10-20&view=month), so Back and deep
  // links land on the same week or month. The selected day decides the visible range.
  const { view: viewMode, date: selectedDate } = readCalendarUrlState(searchParams, todayKey);
  const gridMode = viewMode === 'week' ? 'week' : 'month';
  const anchorDate = useMemo(() => getCalendarAnchor(gridMode, selectedDate), [gridMode, selectedDate]);

  // Loaded ranges by fetch key, so stepping back and forth does not refetch.
  const cacheRef = useRef(new Map<string, LoadedRange>());
  const [loaded, setLoaded] = useState<LoadedRange>({ planned: [], runs: [] });
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [target, setTarget] = useState<WeeklyRunningTargetDto | null>(null);
  const [goal, setGoal] = useState<MyGoalDto | null>(null);
  const [details, setDetails] = useState<Record<string, AssignedWorkout>>({});
  const scrolledFor = useRef('');

  const updateUrl = (patch: Partial<CalendarUrlState>) => {
    setSearchParams(
      (current) => writeCalendarUrlState(current, { ...readCalendarUrlState(current, todayKey), ...patch }, todayKey),
      { replace: true },
    );
  };

  const emptyGrid = useMemo(
    () => buildCalendarRangeGrid(anchorDate, gridMode, {}, todayKey, selectedDate),
    [anchorDate, gridMode, selectedDate, todayKey],
  );
  const fetchWindow = getCalendarFetchWindow(emptyGrid.rangeStart, emptyGrid.rangeEnd);
  const fetchKey = getCalendarFetchKey(fetchWindow);
  const loading = Boolean(athleteEmail && isAthlete && !error && loadedKey !== fetchKey);

  useEffect(() => {
    cacheRef.current.clear();
    setLoaded({ planned: [], runs: [] });
    setLoadedKey('');
  }, [athleteEmail]);

  useEffect(() => {
    if (!athleteEmail || !isAthlete) {
      setLoaded({ planned: [], runs: [] });
      return;
    }

    const cached = cacheRef.current.get(fetchKey);
    if (cached) {
      setLoaded(cached);
      setLoadedKey(fetchKey);
      setError('');
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setError('');
        // Only the visible grid (plus a spare day each side), not the whole history.
        const [athleteWorkoutsResponse, completedWorkoutsResponse] = await Promise.all([
          fetchAthleteWorkouts(fetchWindow),
          fetchWorkouts({ athleteEmail, ...fetchWindow }),
        ]);

        if (!cancelled) {
          const range: LoadedRange = { planned: athleteWorkoutsResponse.items, runs: completedWorkoutsResponse.items };
          cacheRef.current.set(fetchKey, range);
          setLoaded(range);
          setLoadedKey(fetchKey);
        }
      } catch (err) {
        if (!cancelled) {
          setLoaded({ planned: [], runs: [] });
          setError(toApiError(err).message);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [athleteEmail, isAthlete, todayKey, fetchKey, reloadToken]);

  // The weekly target and the race countdown only decorate the week summary: a failure leaves them out.
  useEffect(() => {
    if (!athleteEmail || !isAthlete) return undefined;
    let cancelled = false;
    fetchMyWeeklyRunningTarget().then((value) => { if (!cancelled) setTarget(value); }).catch(() => undefined);
    fetchMyGoal().then((value) => { if (!cancelled) setGoal(value); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [athleteEmail, isAthlete]);

  // Races, notes and days away: the visible range for the grid, the next months for "next race".
  const eventSource = athleteEmail && isAthlete ? { role: 'athlete' as const } : null;
  const rangeEvents = useCalendarEvents(eventSource, fetchWindow.dateFrom, fetchWindow.dateTo);
  const upcomingTo = useMemo(() => toDayKey(addDays(new Date(), 180)), []);
  const upcomingEvents = useCalendarEvents(eventSource, todayKey, upcomingTo);
  const eventsByDay = useMemo(
    () => groupEventsByDay(rangeEvents.events, fetchWindow.dateFrom, fetchWindow.dateTo),
    [fetchWindow.dateFrom, fetchWindow.dateTo, rangeEvents.events],
  );
  const handleEventSaved = (saved: Parameters<typeof rangeEvents.applySaved>[0]) => {
    rangeEvents.applySaved(saved);
    upcomingEvents.applySaved(saved);
  };
  const handleEventDeleted = (eventId: string) => {
    rangeEvents.applyDeleted(eventId);
    upcomingEvents.applyDeleted(eventId);
  };

  // Items of a previous range stay out of the grid while the new one loads.
  const rangeData = loadedKey === fetchKey ? loaded : { planned: [], runs: [] };
  const rangeStartKey = toDayKey(emptyGrid.rangeStart);
  const rangeEndKey = toDayKey(emptyGrid.rangeEnd);
  const weeks = useMemo(
    () => buildRangeWeeks({ rangeStart: rangeStartKey, rangeEnd: rangeEndKey, todayKey, planned: rangeData.planned, runs: rangeData.runs }),
    [rangeStartKey, rangeEndKey, todayKey, rangeData.planned, rangeData.runs],
  );
  const selectedWeek = findWeekOfDay(weeks, selectedDate) ?? weeks[0];
  const selectedDay = findDay(weeks, selectedDate);
  const periodHasWorkouts = weeks.some((week) => week.hasAnything);

  // Structure, paces and notes need the planned-workout detail: fetched for the selected day, shown as they arrive.
  const detailIds = useMemo(
    () => (selectedDay?.entries ?? [])
      .filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled')
      .map((entry) => entry.assignedWorkoutId as string),
    [selectedDay],
  );
  useEffect(() => {
    if (!clubId || !athleteEmail) return undefined;
    const missing = detailIds.filter((id) => !details[id]);
    if (missing.length === 0) return undefined;
    let cancelled = false;
    missing.forEach((id) => {
      getAthletePlannedWorkoutDetail(id, { clubId, athleteEmail })
        .then((detail) => { if (!cancelled) setDetails((current) => ({ ...current, [id]: detail })); })
        .catch(() => undefined);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [athleteEmail, clubId, detailIds]);

  // Week view: once per shown week, bring the selected day into view.
  const jumpToDay = useCallback((dayKey: string) => {
    const node = document.getElementById(`week-day-${dayKey}`);
    if (!node) return;
    node.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, []);
  useEffect(() => {
    if (viewMode !== 'week' || loadedKey !== fetchKey || scrolledFor.current === fetchKey) return;
    scrolledFor.current = fetchKey;
    if (selectedWeek?.hasAnything && selectedDate !== selectedWeek.days[0]?.dayKey) window.requestAnimationFrame(() => jumpToDay(selectedDate));
  }, [viewMode, loadedKey, fetchKey, selectedWeek, selectedDate, jumpToDay]);

  const handleSelectDay = (dayKey: string) => updateUrl({ date: dayKey });
  const handleViewModeChange = (nextViewMode: CalendarViewMode) => updateUrl({ view: nextViewMode });
  const handlePreviousRange = () => updateUrl({ date: stepCalendarDate(gridMode, selectedDate, -1, todayKey) });
  const handleNextRange = () => updateUrl({ date: stepCalendarDate(gridMode, selectedDate, 1, todayKey) });
  const handleToday = () => updateUrl({ date: todayKey });
  const handleRetry = () => {
    setError('');
    setReloadToken((value) => value + 1);
  };

  const backTarget = withCurrentSearch({ to: '/calendar', label: t('Calendar') }, location.search);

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
          title={t('Calendar is available for athlete accounts')}
          description={t('Open this tab from an athlete session to view the training calendar.')}
        />
      </div>
    );
  }

  const monthLabel = getMonthLabel(gridMode === 'month' ? anchorDate : addDays(emptyGrid.rangeStart, 3));
  const rangeLabel = gridMode === 'week' ? getRangeLabel(emptyGrid.rangeStart, emptyGrid.rangeEnd, 'week') : monthLabel;
  const goalInfo = buildWeekGoal(goal?.goalName, goal?.goalDate, todayKey);
  const targetKm = target?.hasTarget ? target.targetKm : null;
  const isCurrentPeriod = gridMode === 'week'
    ? todayKey >= rangeStartKey && todayKey <= rangeEndKey
    : todayKey.slice(0, 7) === toDayKey(anchorDate).slice(0, 7);
  const showSummaries = !loading && !error;
  const dayEntryProps = {
    details,
    periodHasWorkouts,
    loading,
    error: Boolean(error),
    onOpenPlan: openPlan,
    onOpenRun: openRun,
  };

  return (
    <div className="g-page-stack flex min-w-0 flex-col px-4 pt-safe pt-6 pb-8 lg:p-0" data-screen="training-calendar">
      <PageHeader title={t('Calendar')} />

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3" data-testid="calendar-controls">
        <SegmentedControl
          ariaLabel={t('Calendar view')}
          options={VIEW_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
          value={viewMode}
          onChange={handleViewModeChange}
        />
        <DateNavigator
          label={rangeLabel}
          onPrev={handlePreviousRange}
          onNext={handleNextRange}
          onToday={handleToday}
          isCurrent={isCurrentPeriod && selectedDate === todayKey}
          prevLabel={gridMode === 'month' ? t('Previous month') : t('Previous week')}
          nextLabel={gridMode === 'month' ? t('Next month') : t('Next week')}
        />
      </div>

      {error ? <GlassErrorState variant="inline" description={error} onRetry={handleRetry} /> : null}

      {loading ? <GlassLoadingState variant="inline" label={t('Loading your calendar...')} /> : null}

      <div className="grid min-w-0 grid-cols-1 gap-[var(--g-space-section)] lg:grid-cols-[minmax(0,1fr)_minmax(260px,300px)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-[var(--g-space-section)]">
          {viewMode === 'week' ? (
            <GlassCard className="flex min-w-0 flex-col gap-3 p-3 lg:p-[18px]" data-testid="calendar-week-view">
              {selectedWeek && showSummaries ? <WeekSummary week={selectedWeek} targetKm={targetKm} goal={goalInfo} /> : null}
              {selectedWeek ? (
                <CalendarWeekList
                  week={selectedWeek}
                  selectedDate={selectedDate}
                  details={details}
                  loading={loading}
                  error={Boolean(error)}
                  onSelectDay={handleSelectDay}
                  onOpenPlan={openPlan}
                  onOpenRun={openRun}
                />
              ) : null}
            </GlassCard>
          ) : (
            <>
              <GlassCard className="min-w-0 p-2.5 lg:p-[18px]" data-testid="calendar-month-view">
                <TrainingCalendarGrid
                  weeks={weeks}
                  monthKey={toDayKey(anchorDate)}
                  selectedDate={selectedDate}
                  showWeekSummaries={showSummaries}
                  eventsByDay={eventsByDay}
                  onSelectDay={handleSelectDay}
                />
              </GlassCard>
              <div className="flex min-w-0 flex-col gap-3 lg:hidden">
                <CalendarDayPanel dayKey={selectedDate} day={selectedDay} {...dayEntryProps} />
                {selectedWeek && showSummaries ? (
                  <GlassCard variant="tile" className="p-3">
                    <WeekSummary week={selectedWeek} onOpenWeek={() => handleViewModeChange('week')} />
                  </GlassCard>
                ) : null}
              </div>
            </>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-[var(--g-space-section)] lg:sticky lg:top-4">
          {viewMode === 'month' ? (
            <CalendarDayPanel className="hidden lg:flex" dayKey={selectedDate} day={selectedDay} {...dayEntryProps} />
          ) : null}
          <CalendarEventsPanel
            selectedDate={selectedDate}
            todayKey={todayKey}
            rangeEvents={rangeEvents.events}
            upcomingEvents={upcomingEvents.events}
            onSaved={handleEventSaved}
            onDeleted={handleEventDeleted}
          />
        </div>
      </div>
    </div>
  );
}

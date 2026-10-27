import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { CalendarOff, Search } from 'lucide-react';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { toApiError } from '../api/client';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import type { AssignedWorkout } from '../api/planning-contracts';
import type { CalendarEvent } from '../api/range-events-contracts';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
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
import { WeekRings, WeekTimeline } from '../components/training-calendar/WorkoutsWeek';
import { MonthCalendar, MonthHead, MonthLegend } from '../components/training-calendar/WorkoutsMonth';
import { Workouts } from './Workouts';
import type { CalendarViewMode } from '../components/training-calendar/types';
import { useSession } from '../session-provider';
import { withBackNavigation } from '../navigation/backNavigation';
import { t, tk } from '../i18n/i18n.ts';
import { withCurrentSearch } from '../utils/urlState';
import { useCalendarEvents } from '../components/calendar-events/useCalendarEvents';
import { eventLastDay, groupEventsByDay } from '../components/calendar-events/calendar-events';
import { AwayDaysSheet } from '../components/calendar-events/AwayDaysSheet';
import { GlassCard } from '../components/glass';
import type { WeekEntry } from '../utils/athleteWeek';

const VIEW_OPTIONS = [
  { value: 'week', label: tk('Week') },
  { value: 'month', label: tk('Month') },
] as const;

type LoadedRange = { planned: AthleteWorkoutListItemDto[]; runs: WorkoutSummaryListItemDto[] };

function getLocalTodayKey() {
  return toDayKey(new Date());
}

/**
 * "אימונים": the athlete's week, month and history in one screen (/workouts).
 * Week = three soft rings (planned km, workouts, key workouts) and a journal on a time axis; only today is
 * a card. Month = the month's km by type, then one milky calendar (day number + a dot per workout) with the
 * selected day's workouts under it; today is selected by default. List = the history of completed runs by month and week, with filters
 * for period, type and distance. The nearest race lives on the Home screen, not here.
 */
export function TrainingCalendar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const todayKey = getLocalTodayKey();
  // View and selected day live in the URL (/workouts?date=2026-10-20&view=month), so Back and deep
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
  const [details, setDetails] = useState<Record<string, AssignedWorkout>>({});
  // The "I won't be available" sheet: null closed, 'new' adds, an event edits it.
  const [awaySheet, setAwaySheet] = useState<CalendarEvent | 'new' | null>(null);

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
  const isList = viewMode === 'list';
  const loading = Boolean(athleteEmail && isAthlete && !isList && !error && loadedKey !== fetchKey);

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
    // The list loads its own history.
    if (isList) return;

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
  }, [athleteEmail, isAthlete, isList, todayKey, fetchKey, reloadToken]);

  // Race days of the visible range get a flag on their month day; unavailable days get stripes.
  const eventSource = athleteEmail && isAthlete ? { role: 'athlete' as const } : null;
  const rangeEvents = useCalendarEvents(eventSource, fetchWindow.dateFrom, fetchWindow.dateTo);
  const eventsByDay = useMemo(
    () => groupEventsByDay(rangeEvents.events, fetchWindow.dateFrom, fetchWindow.dateTo),
    [fetchWindow.dateFrom, fetchWindow.dateTo, rangeEvents.events],
  );

  // Items of a previous range stay out of the grid while the new one loads.
  const rangeData = loadedKey === fetchKey ? loaded : { planned: [], runs: [] };
  const rangeStartKey = toDayKey(emptyGrid.rangeStart);
  const rangeEndKey = toDayKey(emptyGrid.rangeEnd);
  const weeks = useMemo(
    () => buildRangeWeeks({ rangeStart: rangeStartKey, rangeEnd: rangeEndKey, todayKey, planned: rangeData.planned, runs: rangeData.runs }),
    [rangeStartKey, rangeEndKey, todayKey, rangeData.planned, rangeData.runs],
  );
  const selectedWeek = findWeekOfDay(weeks, selectedDate) ?? weeks[0];
  const weekAway = useMemo(() => {
    const first = selectedWeek?.days[0]?.dayKey ?? '';
    const last = selectedWeek?.days[selectedWeek.days.length - 1]?.dayKey ?? '';
    return rangeEvents.events
      .filter((event) => event.type === 'unavailable' && event.date <= last && eventLastDay(event) >= first)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [rangeEvents.events, selectedWeek]);
  // Days with a workout still to run, for the warning in the away sheet.
  const plannedDays = useMemo(
    () => weeks.flatMap((week) => week.days)
      .filter((day) => day.entries.some((entry) => entry.state === 'upcoming' || entry.state === 'today'))
      .map((day) => day.dayKey),
    [weeks],
  );
  const todayDay = findDay(weeks, todayKey);

  // The coach's note on today's card needs the planned-workout detail: fetched for today, shown as it arrives.
  const detailIds = useMemo(
    () => (todayDay?.entries ?? [])
      .filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled')
      .map((entry) => entry.assignedWorkoutId as string),
    [todayDay],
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

  const handleSelectDay = (dayKey: string) => updateUrl({ date: dayKey });
  const handleViewModeChange = (nextViewMode: CalendarViewMode) => updateUrl({ view: nextViewMode });
  const handlePreviousRange = () => updateUrl({ date: stepCalendarDate(gridMode, selectedDate, -1, todayKey) });
  const handleNextRange = () => updateUrl({ date: stepCalendarDate(gridMode, selectedDate, 1, todayKey) });
  const handleToday = () => updateUrl({ date: todayKey });
  const handleRetry = () => {
    setError('');
    setReloadToken((value) => value + 1);
  };

  const backTarget = withCurrentSearch({ to: '/workouts', label: t('Workouts') }, location.search);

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
      <div className="flex min-w-0 flex-col px-4 pt-safe pb-8 lg:p-0">
        <GlassEmptyState
          title={t('Calendar is available for athlete accounts')}
          description={t('Open this tab from an athlete session to view the training calendar.')}
        />
      </div>
    );
  }

  const monthLabel = getMonthLabel(gridMode === 'month' ? anchorDate : addDays(emptyGrid.rangeStart, 3));
  const rangeLabel = gridMode === 'week' ? getRangeLabel(emptyGrid.rangeStart, emptyGrid.rangeEnd, 'week') : monthLabel;
  const isCurrentPeriod = gridMode === 'week'
    ? todayKey >= rangeStartKey && todayKey <= rangeEndKey
    : todayKey.slice(0, 7) === toDayKey(anchorDate).slice(0, 7);
  const showSummaries = !loading && !error;

  return (
    <div className="g-page-stack flex min-w-0 flex-col px-4 pt-safe pb-8 lg:p-0" data-screen="training-calendar">
      {/* One row: the title, then week | month, history search and "I won't be available" (the far left in Hebrew). */}
      <PageHeader
        title={t('Workouts')}
        actions={(
          <div className="flex min-w-0 items-center gap-2" data-testid="calendar-controls">
            <SegmentedControl
              ariaLabel={t('Calendar view')}
              options={VIEW_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
              value={viewMode}
              onChange={handleViewModeChange}
            />
            <button
              type="button"
              className="g-icon-btn"
              onClick={() => handleViewModeChange(isList ? 'month' : 'list')}
              aria-label={t('Search history')}
              aria-pressed={isList}
              title={t('Search history')}
              data-testid="history-search-button"
            >
              <Search aria-hidden="true" />
            </button>
            <button
              type="button"
              className="g-icon-btn g-away-btn"
              onClick={() => setAwaySheet('new')}
              aria-label={t("I won't be available")}
              title={t("I won't be available")}
              data-testid="away-days-button"
            >
              <CalendarOff aria-hidden="true" />
            </button>
          </div>
        )}
      />

      {/* The week keeps its own navigator; the month carries it in the calendar card's head. */}
      {viewMode === 'week' ? (
        <DateNavigator
          label={rangeLabel}
          onPrev={handlePreviousRange}
          onNext={handleNextRange}
          onToday={handleToday}
          isCurrent={isCurrentPeriod && selectedDate === todayKey}
          prevLabel={t('Previous week')}
          nextLabel={t('Next week')}
        />
      ) : null}

      <AwayDaysSheet
        open={awaySheet !== null}
        onOpenChange={(next) => { if (!next) setAwaySheet(null); }}
        event={awaySheet && awaySheet !== 'new' ? awaySheet : null}
        initialDate={selectedDate < todayKey ? todayKey : selectedDate}
        plannedDays={plannedDays}
        onSaved={rangeEvents.applySaved}
        onDeleted={rangeEvents.applyDeleted}
      />

      {isList ? (
        <Workouts embedded />
      ) : (
        <>
          {error ? <GlassErrorState variant="inline" description={error} onRetry={handleRetry} /> : null}

          {loading ? <GlassLoadingState variant="inline" label={t('Loading your calendar...')} /> : null}

          {viewMode === 'week' ? (
            <div className="flex min-w-0 flex-col gap-[var(--g-space-section)]" data-testid="calendar-week-view">
              {selectedWeek && showSummaries ? (
                <GlassCard className="min-w-0 p-4 lg:p-[18px]">
                  <WeekRings week={selectedWeek} />
                </GlassCard>
              ) : null}
              {selectedWeek && !loading ? (
                <WeekTimeline week={selectedWeek}
                  details={details}
                  onOpenPlan={openPlan}
                  onOpenRun={openRun}
                  away={weekAway}
                  onOpenAway={setAwaySheet}
                />
              ) : null}
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-3" data-testid="calendar-month-view">
              <MonthCalendar
                weeks={weeks}
                monthKey={toDayKey(anchorDate)}
                selectedDate={selectedDate}
                eventsByDay={eventsByDay}
                loading={loading}
                onSelectDay={handleSelectDay}
                onOpenPlan={openPlan}
                onOpenRun={openRun}
                onOpenAway={setAwaySheet}
                onSwipe={(step) => (step < 0 ? handlePreviousRange() : handleNextRange())}
                head={(
                  <MonthHead
                    weeks={showSummaries ? weeks : []}
                    monthKey={toDayKey(anchorDate)}
                    todayKey={todayKey}
                    label={monthLabel}
                    onPrev={handlePreviousRange}
                    onNext={handleNextRange}
                    onToday={handleToday}
                    isCurrent={isCurrentPeriod && selectedDate === todayKey}
                  />
                )}
                foot={showSummaries ? <MonthLegend weeks={weeks} monthKey={toDayKey(anchorDate)} todayKey={todayKey} /> : null}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

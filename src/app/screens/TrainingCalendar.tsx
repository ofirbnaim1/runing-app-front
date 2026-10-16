import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import type { ExecutionStatus } from '../api/execution-status';
import { GlassEmptyState, GlassLoadingState, PageHeader, SegmentedControl, StatusBadge } from '../components/glass';
import {
  addDays,
  buildCalendarRangeGrid,
  buildCalendarWorkoutItems,
  getMonthLabel,
  getRangeLabel,
  groupWorkoutsByDay,
  sortDayItems,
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
import { CalendarAgendaList } from '../components/training-calendar/CalendarAgendaList';
import { SelectedCalendarDay } from '../components/training-calendar/SelectedCalendarDay';
import { TrainingCalendarGrid } from '../components/training-calendar/TrainingCalendarGrid';
import type { CalendarViewMode, CalendarWorkoutItem } from '../components/training-calendar/types';
import { useSession } from '../session-provider';
import { withBackNavigation } from '../navigation/backNavigation';
import { t, tk } from '../i18n/i18n.ts';
import { withCurrentSearch } from '../utils/urlState';
import { CalendarEventsPanel } from '../components/calendar-events/CalendarEventsPanel';
import { useCalendarEvents } from '../components/calendar-events/useCalendarEvents';
import { groupEventsByDay } from '../components/calendar-events/calendar-events';

const VIEW_OPTIONS = [
  { value: 'week', label: tk('Week') },
  { value: 'month', label: tk('Month') },
  { value: 'list', label: tk('List') },
] as const;

const LEGEND_STATUSES: ExecutionStatus[] = ['completed', 'partial', 'planned', 'missed', 'unplanned'];

function getLocalTodayKey() {
  return toDayKey(new Date());
}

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
  const cacheRef = useRef(new Map<string, CalendarWorkoutItem[]>());
  const [items, setItems] = useState<CalendarWorkoutItem[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);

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
    setItems([]);
    setLoadedKey('');
  }, [athleteEmail]);

  useEffect(() => {
    if (!athleteEmail || !isAthlete) {
      setItems([]);
      return;
    }

    const cached = cacheRef.current.get(fetchKey);
    if (cached) {
      setItems(cached);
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
          const normalized = buildCalendarWorkoutItems(
            athleteWorkoutsResponse.items,
            completedWorkoutsResponse.items,
            todayKey,
          );
          cacheRef.current.set(fetchKey, normalized);
          setItems(normalized);
          setLoadedKey(fetchKey);
        }
      } catch (err) {
        if (!cancelled) {
          setItems([]);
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
  const visibleItems = loadedKey === fetchKey ? items : [];
  const workoutsByDay = useMemo(() => groupWorkoutsByDay(visibleItems), [visibleItems]);

  const rangeGrid = useMemo(
    () => buildCalendarRangeGrid(anchorDate, gridMode, workoutsByDay, todayKey, selectedDate),
    [anchorDate, gridMode, selectedDate, todayKey, workoutsByDay],
  );

  const selectedDayWorkouts = useMemo(
    () => (selectedDate ? sortDayItems(workoutsByDay[selectedDate] ?? []) : []),
    [selectedDate, workoutsByDay],
  );

  // Items of the visible range in day order; the month list keeps to the month itself.
  const rangeItems = useMemo(() => {
    const cells = viewMode === 'list' ? rangeGrid.cells.filter((cell) => cell.inCurrentMonth) : rangeGrid.cells;
    return cells.flatMap((cell) => cell.items);
  }, [rangeGrid.cells, viewMode]);

  const periodHasWorkouts = rangeGrid.cells.some((cell) => cell.items.length > 0);

  // In the month grid a day of the next or previous month moves the month with it.
  const handleSelectDay = (dayKey: string) => updateUrl({ date: dayKey });

  const handleViewModeChange = (nextViewMode: CalendarViewMode) => updateUrl({ view: nextViewMode });

  const handlePreviousRange = () => updateUrl({ date: stepCalendarDate(gridMode, selectedDate, -1, todayKey) });

  const handleNextRange = () => updateUrl({ date: stepCalendarDate(gridMode, selectedDate, 1, todayKey) });

  const handleToday = () => updateUrl({ date: todayKey });

  const handleRetry = () => {
    setError('');
    setReloadToken((value) => value + 1);
  };

  const handleOpenWorkout = (workout: CalendarWorkoutItem) => {
    if (workout.actionType === 'viewDetails' && workout.activityId) {
      navigate(`/workout/${workout.activityId}`, {
        state: withBackNavigation({
          workoutTitle: workout.title,
          comparisonAvailable: workout.comparisonAvailable,
          plannedWorkoutKey: workout.plannedWorkoutKey,
          athleteEmail,
          clubId,
          source: 'calendar',
        }, withCurrentSearch({ to: '/calendar', label: t('Calendar') }, location.search)),
      });
      return;
    }

    if (workout.actionType === 'viewSchedule' && workout.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
        state: withBackNavigation({
          preview: {
            id: workout.id,
            title: workout.title,
            date: workout.displayDate || workout.scheduledDate || '',
            status: workout.primaryStatus === 'completed' ? 'completed' : 'scheduled',
            type: workout.primaryStatus === 'completed' ? 'activity' : 'planned',
            distanceMeters: workout.distanceMeters,
            durationSeconds: workout.durationSeconds,
            avgPace: workout.avgPace || '',
            avgHr: workout.avgHr,
            targetSummary: workout.targetSummary,
            activityId: workout.activityId,
            assignedWorkoutId: workout.assignedWorkoutId,
            plannedWorkoutKey: workout.plannedWorkoutKey,
            comparisonAvailable: workout.comparisonAvailable,
            source: 'calendar',
          },
          clubId,
          athleteEmail,
          source: 'calendar',
        }, withCurrentSearch({ to: '/calendar', label: t('Calendar') }, location.search)),
      });
    }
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

  const monthLabel = getMonthLabel(gridMode === 'month' ? anchorDate : addDays(rangeGrid.rangeStart, 3));
  const rangeLabel = gridMode === 'week' ? getRangeLabel(rangeGrid.rangeStart, rangeGrid.rangeEnd, 'week') : monthLabel;

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-6 pb-8 lg:gap-5 lg:p-0" data-screen="training-calendar">
      <PageHeader
        title={t('Training Calendar')}
        subtitle={rangeLabel}
        actions={(
          <>
            <div className="flex items-center gap-2">
              <button type="button" className="g-icon-btn" onClick={handlePreviousRange} aria-label={gridMode === 'month' ? t('Previous month') : t('Previous week')}>
                <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
              </button>
              <button type="button" className="g-btn g-btn-sm" onClick={handleToday}>{t('Today')}</button>
              <button type="button" className="g-icon-btn" onClick={handleNextRange} aria-label={gridMode === 'month' ? t('Next month') : t('Next week')}>
                <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>
            <SegmentedControl ariaLabel={t('Calendar view')} options={VIEW_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))} value={viewMode} onChange={handleViewModeChange} />
          </>
        )}
      />

      {viewMode === 'week' ? (
        <Link
          to={`/week?week=${toDayKey(rangeGrid.rangeStart)}`}
          className="g-link inline-flex min-h-[44px] items-center gap-1.5 self-start text-sm"
          data-testid="calendar-week-link"
        >
          {t('See this week day by day')}
          <ChevronLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
        </Link>
      ) : null}

      {error ? (
        <div role="alert" className="g-glass g-card flex flex-wrap items-center justify-between gap-3 border-missed/40 p-4 text-[13.5px] text-missed">
          <span className="min-w-0">{error}</span>
          <button type="button" className="g-btn g-btn-sm" onClick={handleRetry}>{t('Retry')}</button>
        </div>
      ) : null}

      {loading ? <GlassLoadingState variant="inline" label={t('Loading your calendar...')} /> : null}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {viewMode === 'list' ? (
            <CalendarAgendaList
              title={monthLabel}
              items={rangeItems}
              selectedDate={selectedDate}
              emptyLabel={t('No planned workouts or runs this month.')}
              loading={loading}
              error={Boolean(error)}
              onSelectDay={handleSelectDay}
              onOpenWorkout={handleOpenWorkout}
            />
          ) : (
            <div className="g-glass g-card min-w-0 p-2.5 lg:p-[18px]">
              <TrainingCalendarGrid
                viewMode={gridMode}
                cells={rangeGrid.cells}
                todayKey={todayKey}
                showWeekSummaries={!loading && !error}
                eventsByDay={eventsByDay}
                onSelectDay={handleSelectDay}
                onOpenWorkout={handleOpenWorkout}
              />
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
          <SelectedCalendarDay
            selectedDate={selectedDate}
            todayKey={todayKey}
            workouts={selectedDayWorkouts}
            periodHasWorkouts={periodHasWorkouts}
            loading={loading}
            error={Boolean(error)}
            onOpenWorkout={handleOpenWorkout}
          />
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

      {viewMode === 'week' ? (
        <CalendarAgendaList
          className="lg:hidden"
          title={rangeGrid.cells.some((cell) => cell.isToday) ? t('This week') : t('Week')}
          items={rangeItems}
          selectedDate={selectedDate}
          emptyLabel={t('Nothing planned or recorded this week.')}
          loading={loading}
          error={Boolean(error)}
          onSelectDay={handleSelectDay}
          onOpenWorkout={handleOpenWorkout}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-2" aria-label={t('Status legend')} role="group">
        {LEGEND_STATUSES.map((status) => (
          <StatusBadge key={status} status={status} />
        ))}
      </div>
    </div>
  );
}

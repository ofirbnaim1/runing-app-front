import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import type { ExecutionStatus } from '../api/execution-status';
import { GlassEmptyState, GlassLoadingState, PageHeader, SegmentedControl, StatusBadge } from '../components/glass';
import {
  addDays,
  addMonths,
  buildCalendarRangeGrid,
  buildCalendarWorkoutItems,
  getMonthKey,
  getMonthLabel,
  getRangeLabel,
  getRangeStepDays,
  groupWorkoutsByDay,
  pickSelectedDateForRange,
  sortDayItems,
  startOfMonth,
  startOfWeek,
  toDayKey,
} from '../components/training-calendar/calendar-utils';
import { CalendarAgendaList } from '../components/training-calendar/CalendarAgendaList';
import { SelectedCalendarDay } from '../components/training-calendar/SelectedCalendarDay';
import { TrainingCalendarGrid } from '../components/training-calendar/TrainingCalendarGrid';
import type { CalendarViewMode, CalendarWorkoutItem } from '../components/training-calendar/types';
import { useSession } from '../session-provider';
import { withBackNavigation } from '../navigation/backNavigation';

const VIEW_OPTIONS = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'list', label: 'List' },
] as const;

const LEGEND_STATUSES: ExecutionStatus[] = ['completed', 'partial', 'planned', 'missed', 'unplanned'];

function getLocalToday() {
  return new Date();
}

function getLocalTodayKey() {
  return toDayKey(getLocalToday());
}

function dateFromDayKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }

  return new Date(year, month - 1, day);
}

export function TrainingCalendar() {
  const navigate = useNavigate();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const todayKey = getLocalTodayKey();
  const [items, setItems] = useState<CalendarWorkoutItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState(() => startOfWeek(getLocalToday()));
  const [selectedDate, setSelectedDate] = useState(() => getLocalTodayKey());
  const gridMode = viewMode === 'week' ? 'week' : 'month';

  useEffect(() => {
    if (!athleteEmail || !isAthlete) {
      setItems([]);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const [athleteWorkoutsResponse, completedWorkoutsResponse] = await Promise.all([
          fetchAthleteWorkouts(),
          fetchWorkouts({ athleteEmail }),
        ]);

        if (!cancelled) {
          const normalized = buildCalendarWorkoutItems(
            athleteWorkoutsResponse.items,
            completedWorkoutsResponse.items,
            todayKey,
          );
          setItems(normalized);
        }
      } catch (err) {
        if (!cancelled) {
          setItems([]);
          setError(toApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, isAthlete, todayKey]);

  const workoutsByDay = useMemo(() => groupWorkoutsByDay(items), [items]);

  const rangeGrid = useMemo(
    () => buildCalendarRangeGrid(anchorDate, gridMode, workoutsByDay, todayKey, selectedDate),
    [anchorDate, gridMode, selectedDate, todayKey, workoutsByDay],
  );

  useEffect(() => {
    const nextSelectedDate = pickSelectedDateForRange(
      selectedDate,
      rangeGrid.rangeStart,
      rangeGrid.rangeEnd,
      workoutsByDay,
      todayKey,
    );

    if (nextSelectedDate !== selectedDate) {
      setSelectedDate(nextSelectedDate);
    }
  }, [rangeGrid.rangeEnd, rangeGrid.rangeStart, selectedDate, todayKey, workoutsByDay]);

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

  const handleSelectDay = (dayKey: string) => {
    setSelectedDate(dayKey);

    if (gridMode !== 'month') {
      return;
    }

    const [year, month] = dayKey.split('-').map(Number);
    if (!Number.isFinite(year) || !Number.isFinite(month)) {
      return;
    }

    const targetMonth = new Date(year, month - 1, 1);
    if (getMonthKey(targetMonth) !== getMonthKey(anchorDate)) {
      setAnchorDate(targetMonth);
    }
  };

  const handleViewModeChange = (nextViewMode: CalendarViewMode) => {
    const baseDate = dateFromDayKey(selectedDate) ?? getLocalToday();
    setViewMode(nextViewMode);
    setAnchorDate(nextViewMode === 'week' ? startOfWeek(baseDate) : startOfMonth(baseDate));
  };

  const handlePreviousRange = () => {
    if (gridMode === 'month') {
      setAnchorDate((current) => addMonths(startOfMonth(current), -1));
      return;
    }

    setAnchorDate((current) => addDays(startOfWeek(current), -getRangeStepDays('week')));
  };

  const handleNextRange = () => {
    if (gridMode === 'month') {
      setAnchorDate((current) => addMonths(startOfMonth(current), 1));
      return;
    }

    setAnchorDate((current) => addDays(startOfWeek(current), getRangeStepDays('week')));
  };

  const handleToday = () => {
    const today = getLocalToday();
    setAnchorDate(gridMode === 'month' ? startOfMonth(today) : startOfWeek(today));
    setSelectedDate(toDayKey(today));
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
        }, { to: '/calendar', label: 'Calendar' }),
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
        }, { to: '/calendar', label: 'Calendar' }),
      });
    }
  };

  if (!athleteEmail || !isAthlete) {
    return (
      <div className="flex min-w-0 flex-col px-4 pt-safe pt-8 pb-8 lg:p-0">
        <GlassEmptyState
          title="Calendar is available for athlete accounts"
          description="Open this tab from an athlete session to view the training calendar."
        />
      </div>
    );
  }

  const monthLabel = getMonthLabel(gridMode === 'month' ? anchorDate : addDays(rangeGrid.rangeStart, 3));
  const rangeLabel = gridMode === 'week' ? getRangeLabel(rangeGrid.rangeStart, rangeGrid.rangeEnd, 'week') : monthLabel;
  const stepLabel = gridMode === 'month' ? 'month' : 'week';

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pt-6 pb-8 lg:gap-5 lg:p-0" data-screen="training-calendar">
      <PageHeader
        title="Training Calendar"
        subtitle={rangeLabel}
        actions={(
          <>
            <div className="flex items-center gap-2">
              <button type="button" className="g-icon-btn" onClick={handlePreviousRange} aria-label={`Previous ${stepLabel}`}>
                <ChevronLeft aria-hidden="true" />
              </button>
              <button type="button" className="g-btn g-btn-sm" onClick={handleToday}>Today</button>
              <button type="button" className="g-icon-btn" onClick={handleNextRange} aria-label={`Next ${stepLabel}`}>
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
            <SegmentedControl ariaLabel="Calendar view" options={VIEW_OPTIONS} value={viewMode} onChange={handleViewModeChange} />
          </>
        )}
      />

      {error ? (
        <div role="alert" className="g-glass g-card border-missed/40 p-4 text-[13.5px] text-missed">{error}</div>
      ) : null}

      {loading ? <GlassLoadingState variant="inline" label="Loading your calendar..." /> : null}

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,340px)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {viewMode === 'list' ? (
            <CalendarAgendaList
              title={monthLabel}
              items={rangeItems}
              selectedDate={selectedDate}
              emptyLabel="No planned workouts or runs this month."
              onSelectDay={setSelectedDate}
              onOpenWorkout={handleOpenWorkout}
            />
          ) : (
            <div className="g-glass g-card min-w-0 p-2.5 lg:p-[18px]">
              <TrainingCalendarGrid viewMode={gridMode} cells={rangeGrid.cells} onSelectDay={handleSelectDay} />
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
          <SelectedCalendarDay
            selectedDate={selectedDate}
            todayKey={todayKey}
            workouts={selectedDayWorkouts}
            periodHasWorkouts={periodHasWorkouts}
            onOpenWorkout={handleOpenWorkout}
          />
        </div>
      </div>

      {viewMode === 'week' ? (
        <CalendarAgendaList
          className="lg:hidden"
          title="This week"
          items={rangeItems}
          selectedDate={selectedDate}
          emptyLabel="Nothing planned or recorded this week."
          onSelectDay={setSelectedDate}
          onOpenWorkout={handleOpenWorkout}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-center gap-2" aria-label="Status legend" role="group">
        {LEGEND_STATUSES.map((status) => (
          <StatusBadge key={status} status={status} />
        ))}
      </div>
    </div>
  );
}

import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { BottomNav } from '../components/BottomNav';
import {
  addDays,
  addMonths,
  buildCalendarRangeGrid,
  buildCalendarWorkoutItems,
  getMonthKey,
  getRangeLabel,
  getRangeStepDays,
  groupWorkoutsByDay,
  pickSelectedDateForRange,
  startOfMonth,
  startOfWeek,
  toDayKey,
} from '../components/training-calendar/calendar-utils';
import { SelectedCalendarDay } from '../components/training-calendar/SelectedCalendarDay';
import { TrainingCalendarGrid } from '../components/training-calendar/TrainingCalendarGrid';
import type { CalendarRangeMode, CalendarWorkoutItem } from '../components/training-calendar/types';
import { Card } from '../components/ui/card';
import { useSession } from '../session-provider';

const TODAY = new Date('2026-07-18T12:00:00');

export function TrainingCalendar() {
  const navigate = useNavigate();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const todayKey = toDayKey(TODAY);
  const [items, setItems] = useState<CalendarWorkoutItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rangeMode, setRangeMode] = useState<CalendarRangeMode>('week');
  const [anchorDate, setAnchorDate] = useState(startOfWeek(TODAY));
  const [selectedDate, setSelectedDate] = useState(todayKey);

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
    () => buildCalendarRangeGrid(anchorDate, rangeMode, workoutsByDay, todayKey, selectedDate),
    [anchorDate, rangeMode, selectedDate, todayKey, workoutsByDay],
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
    () => (selectedDate ? workoutsByDay[selectedDate] ?? [] : []),
    [selectedDate, workoutsByDay],
  );

  const periodHasWorkouts = useMemo(() => {
    const startKey = toDayKey(rangeGrid.rangeStart);
    const endKey = toDayKey(rangeGrid.rangeEnd);
    return Object.keys(workoutsByDay).some((dayKey) => dayKey >= startKey && dayKey <= endKey);
  }, [rangeGrid.rangeEnd, rangeGrid.rangeStart, workoutsByDay]);

  const handleSelectDay = (dayKey: string) => {
    setSelectedDate(dayKey);

    if (rangeMode !== 'month') {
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

  const handleRangeModeChange = (nextRangeMode: CalendarRangeMode) => {
    setRangeMode(nextRangeMode);
    if (nextRangeMode === 'month') {
      setAnchorDate(startOfMonth(anchorDate));
    } else {
      setAnchorDate(startOfWeek(anchorDate));
    }
  };

  const handlePreviousRange = () => {
    if (rangeMode === 'month') {
      setAnchorDate((current) => addMonths(startOfMonth(current), -1));
      return;
    }

    setAnchorDate((current) => addDays(startOfWeek(current), -getRangeStepDays(rangeMode)));
  };

  const handleNextRange = () => {
    if (rangeMode === 'month') {
      setAnchorDate((current) => addMonths(startOfMonth(current), 1));
      return;
    }

    setAnchorDate((current) => addDays(startOfWeek(current), getRangeStepDays(rangeMode)));
  };

  const handleToday = () => {
    setAnchorDate(rangeMode === 'month' ? startOfMonth(TODAY) : startOfWeek(TODAY));
    setSelectedDate(todayKey);
  };

  const handleOpenWorkout = (workout: CalendarWorkoutItem) => {
    if (workout.actionType === 'viewDetails' && workout.activityId) {
      navigate(`/workout/${workout.activityId}`, {
        state: {
          workoutTitle: workout.title,
          comparisonAvailable: workout.comparisonAvailable,
          plannedWorkoutKey: workout.plannedWorkoutKey,
          athleteEmail,
          clubId,
          source: 'calendar',
        },
      });
      return;
    }

    if (workout.actionType === 'viewSchedule' && workout.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
        state: {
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
            targetSummary: '',
            activityId: workout.activityId,
            assignedWorkoutId: workout.assignedWorkoutId,
            plannedWorkoutKey: workout.plannedWorkoutKey,
            comparisonAvailable: workout.comparisonAvailable,
            source: 'calendar',
          },
          clubId,
          athleteEmail,
          source: 'calendar',
        },
      });
    }
  };

  if (!athleteEmail || !isAthlete) {
    return (
      <div className="min-h-screen bg-zinc-950 pb-24 text-white">
        <div className="flex min-h-screen items-center justify-center px-6">
          <Card className="w-full max-w-md border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <h1 className="mb-2 text-xl font-semibold">Calendar is available for athlete accounts</h1>
            <p className="text-sm text-zinc-400">Open this tab from an athlete session to view the training calendar.</p>
          </Card>
        </div>
        <BottomNav />
      </div>
    );
  }

  return (
    <div className="app-screen bg-zinc-950 text-white">
      <div className="app-content min-w-0 space-y-4 overflow-x-hidden px-4 pt-safe pt-8 pb-28">
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        {loading ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-6 text-center">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-zinc-400">Loading calendar...</p>
          </Card>
        ) : null}

        <TrainingCalendarGrid
          title="Calendar"
          rangeLabel={getRangeLabel(rangeGrid.rangeStart, rangeGrid.rangeEnd, rangeMode)}
          rangeMode={rangeMode}
          cells={rangeGrid.cells}
          onPreviousRange={handlePreviousRange}
          onNextRange={handleNextRange}
          onToday={handleToday}
          onRangeModeChange={handleRangeModeChange}
          onSelectDay={handleSelectDay}
        />

        <SelectedCalendarDay
          selectedDate={selectedDate}
          workouts={selectedDayWorkouts}
          periodHasWorkouts={periodHasWorkouts}
          onOpenWorkout={handleOpenWorkout}
        />
      </div>

      <BottomNav />
    </div>
  );
}

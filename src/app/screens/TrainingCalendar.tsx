import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { BottomNav } from '../components/BottomNav';
import {
  addMonths,
  buildCalendarWorkoutItems,
  buildMonthGrid,
  getMonthKey,
  getMonthLabel,
  groupWorkoutsByDay,
  pickDefaultSelectedDate,
  startOfMonth,
  toDayKey,
} from '../components/training-calendar/calendar-utils';
import { SelectedCalendarDay } from '../components/training-calendar/SelectedCalendarDay';
import { TrainingCalendarGrid } from '../components/training-calendar/TrainingCalendarGrid';
import type { CalendarWorkoutItem } from '../components/training-calendar/types';
import { Card } from '../components/ui/card';
import { useSession } from '../session-provider';

function getTodayDate() {
  return new Date();
}

export function TrainingCalendar() {
  const navigate = useNavigate();
  const { athleteEmail, authContext } = useSession();
  const clubId = authContext?.club?.clubId?.trim() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const [items, setItems] = useState<CalendarWorkoutItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const today = getTodayDate();
  const todayKey = toDayKey(today);
  const [visibleMonth, setVisibleMonth] = useState(startOfMonth(today));
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [autoSelectedMonthKey, setAutoSelectedMonthKey] = useState(getMonthKey(startOfMonth(today)));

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
  const visibleMonthKey = useMemo(() => getMonthKey(visibleMonth), [visibleMonth]);
  const selectedDayWorkouts = useMemo(
    () => (selectedDate ? workoutsByDay[selectedDate] ?? [] : []),
    [selectedDate, workoutsByDay],
  );
  const monthHasWorkouts = useMemo(
    () => Object.keys(workoutsByDay).some((dayKey) => dayKey.startsWith(visibleMonthKey)),
    [visibleMonthKey, workoutsByDay],
  );

  useEffect(() => {
    const shouldAutoSelect = autoSelectedMonthKey !== visibleMonthKey || !selectedDate || !selectedDate.startsWith(visibleMonthKey);
    if (!shouldAutoSelect) {
      return;
    }

    const nextSelectedDate = pickDefaultSelectedDate(visibleMonth, workoutsByDay, todayKey);
    setSelectedDate(nextSelectedDate);
    setAutoSelectedMonthKey(visibleMonthKey);
  }, [autoSelectedMonthKey, selectedDate, todayKey, visibleMonth, visibleMonthKey, workoutsByDay]);

  const cells = useMemo(
    () => buildMonthGrid(visibleMonth, workoutsByDay, todayKey, selectedDate),
    [selectedDate, todayKey, visibleMonth, workoutsByDay],
  );

  const handleSelectDay = (dayKey: string) => {
    setSelectedDate(dayKey);
    const [year, month] = dayKey.split('-').map(Number);
    if (!Number.isFinite(year) || !Number.isFinite(month)) {
      return;
    }

    const targetMonth = new Date(year, month - 1, 1);
    if (getMonthKey(targetMonth) !== visibleMonthKey) {
      setVisibleMonth(targetMonth);
      setAutoSelectedMonthKey(getMonthKey(targetMonth));
    }
  };

  const handleOpenWorkout = (workout: CalendarWorkoutItem) => {
    if (workout.actionType === 'viewDetails' && workout.activityId) {
      navigate(`/workout/${workout.activityId}`, {
        state: {
          workoutTitle: workout.title,
          comparisonAvailable: workout.comparisonAvailable,
          plannedWorkoutKey: workout.plannedWorkoutKey,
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
            source: '',
          },
          clubId,
          athleteEmail,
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
          monthLabel={getMonthLabel(visibleMonth)}
          cells={cells}
          onPreviousMonth={() => setVisibleMonth((current) => addMonths(current, -1))}
          onNextMonth={() => setVisibleMonth((current) => addMonths(current, 1))}
          onToday={() => {
            const currentMonth = startOfMonth(today);
            setVisibleMonth(currentMonth);
            setSelectedDate(todayKey);
            setAutoSelectedMonthKey(getMonthKey(currentMonth));
          }}
          onSelectDay={handleSelectDay}
        />

        <SelectedCalendarDay
          selectedDate={selectedDate}
          workouts={selectedDayWorkouts}
          monthHasWorkouts={monthHasWorkouts}
          onOpenWorkout={handleOpenWorkout}
        />
      </div>

      <BottomNav />
    </div>
  );
}

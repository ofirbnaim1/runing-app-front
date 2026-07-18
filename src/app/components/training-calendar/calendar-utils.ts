import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import type { CalendarDayCellModel, CalendarWorkoutItem, CalendarWorkoutStatus } from './types';

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function parseLocalDate(value: string | null | undefined) {
  const normalized = value?.trim();
  if (!normalized) {
    return null;
  }

  const isoDateMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateMatch) {
    return new Date(Number(isoDateMatch[1]), Number(isoDateMatch[2]) - 1, Number(isoDateMatch[3]));
  }

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed;
}

export function toDayKey(value: Date | string | null | undefined) {
  const parsed = value instanceof Date ? value : parseLocalDate(value);
  if (!parsed || Number.isNaN(parsed.getTime())) {
    return '';
  }

  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addMonths(date: Date, delta: number) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

export function isSameMonth(left: Date | string, right: Date | string) {
  const leftDate = left instanceof Date ? left : parseLocalDate(left);
  const rightDate = right instanceof Date ? right : parseLocalDate(right);
  if (!leftDate || !rightDate) {
    return false;
  }

  return leftDate.getFullYear() === rightDate.getFullYear() && leftDate.getMonth() === rightDate.getMonth();
}

export function getMonthKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function getMonthLabel(date: Date) {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(date);
}

export function getWeekdayLabels() {
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
}

function compareStatusPriority(left: CalendarWorkoutStatus, right: CalendarWorkoutStatus) {
  const priority: Record<CalendarWorkoutStatus, number> = {
    missed: 0,
    completed: 1,
    scheduled: 2,
  };

  return priority[left] - priority[right];
}

function normalizeAthleteWorkoutItem(workout: AthleteWorkoutListItemDto, todayKey: string) {
  const completed = workout.status === 'completed' || Boolean(workout.activityId || workout.completedAt);
  const scheduledDateKey = toDayKey(workout.scheduledDate);
  const completedDateKey = toDayKey(workout.completedAt);
  const displayDate = completedDateKey || scheduledDateKey || null;

  if (!displayDate) {
    return null;
  }

  let primaryStatus: CalendarWorkoutStatus = 'scheduled';
  if (completed) {
    primaryStatus = 'completed';
  } else if (scheduledDateKey && scheduledDateKey < todayKey) {
    primaryStatus = 'missed';
  }

  return {
    id: workout.id,
    title: workout.title,
    primaryStatus,
    scheduledDate: workout.scheduledDate || null,
    completedAt: workout.completedAt || null,
    displayDate,
    distanceMeters: workout.distanceMeters ?? null,
    durationSeconds: workout.durationSeconds ?? null,
    avgPace: null,
    avgHr: null,
    activityId: workout.activityId ?? null,
    assignedWorkoutId: workout.assignedWorkoutId ?? null,
    plannedWorkoutKey: workout.plannedWorkoutKey ?? null,
    actionType: completed ? 'viewDetails' : 'viewSchedule',
    comparisonAvailable: Boolean(workout.comparisonAvailable && workout.activityId && workout.plannedWorkoutKey),
  } satisfies CalendarWorkoutItem;
}

function normalizeCompletedWorkoutItem(workout: WorkoutSummaryListItemDto) {
  const displayDate = toDayKey(workout.activityDate || workout.date);
  if (!displayDate) {
    return null;
  }

  return {
    id: workout.activityId,
    title: workout.workoutName,
    primaryStatus: 'completed',
    scheduledDate: null,
    completedAt: workout.activityDate || workout.date || null,
    displayDate,
    distanceMeters: Number.isFinite(workout.totalDistanceKm) ? Math.round(workout.totalDistanceKm * 1000) : null,
    durationSeconds: Number.isFinite(workout.totalTimeSeconds) ? workout.totalTimeSeconds : null,
    avgPace: workout.avgPace || null,
    avgHr: workout.avgHr || null,
    activityId: workout.activityId,
    assignedWorkoutId: null,
    plannedWorkoutKey: null,
    actionType: 'viewDetails',
    comparisonAvailable: false,
  } satisfies CalendarWorkoutItem;
}

export function buildCalendarWorkoutItems(
  athleteWorkouts: AthleteWorkoutListItemDto[],
  completedWorkouts: WorkoutSummaryListItemDto[],
  todayKey: string,
) {
  const normalizedItems = athleteWorkouts
    .map((workout) => normalizeAthleteWorkoutItem(workout, todayKey))
    .filter((item): item is CalendarWorkoutItem => Boolean(item));

  const completedByActivityId = new Map(completedWorkouts.map((item) => [item.activityId, item] as const));
  const representedActivityIds = new Set<string>();

  const mergedCanonical = normalizedItems.map((item) => {
    if (item.activityId) {
      representedActivityIds.add(item.activityId);
    }

    if (!item.activityId) {
      return item;
    }

    const completed = completedByActivityId.get(item.activityId);
    if (!completed) {
      return item;
    }

    return {
      ...item,
      primaryStatus: 'completed' as const,
      actionType: 'viewDetails' as const,
      displayDate: toDayKey(completed.activityDate || completed.date) || item.displayDate,
      completedAt: completed.activityDate || completed.date || item.completedAt,
      distanceMeters: Number.isFinite(completed.totalDistanceKm) ? Math.round(completed.totalDistanceKm * 1000) : item.distanceMeters,
      durationSeconds: Number.isFinite(completed.totalTimeSeconds) ? completed.totalTimeSeconds : item.durationSeconds,
      avgPace: completed.avgPace || item.avgPace,
      avgHr: completed.avgHr || item.avgHr,
      comparisonAvailable: Boolean(item.comparisonAvailable && item.activityId && item.plannedWorkoutKey),
    };
  });

  const standaloneCompleted = completedWorkouts
    .filter((workout) => !representedActivityIds.has(workout.activityId))
    .map((workout) => normalizeCompletedWorkoutItem(workout))
    .filter((item): item is CalendarWorkoutItem => Boolean(item));

  return [...mergedCanonical, ...standaloneCompleted].sort((left, right) => {
    if (left.displayDate && right.displayDate && left.displayDate !== right.displayDate) {
      return right.displayDate.localeCompare(left.displayDate);
    }

    return left.title.localeCompare(right.title);
  });
}

export function groupWorkoutsByDay(items: CalendarWorkoutItem[]) {
  return items.reduce<Record<string, CalendarWorkoutItem[]>>((accumulator, item) => {
    if (!item.displayDate) {
      return accumulator;
    }

    accumulator[item.displayDate] ??= [];
    accumulator[item.displayDate].push(item);
    return accumulator;
  }, {});
}

export function buildMonthGrid(
  visibleMonth: Date,
  workoutsByDay: Record<string, CalendarWorkoutItem[]>,
  todayKey: string,
  selectedDayKey: string,
) {
  const monthStart = startOfMonth(visibleMonth);
  const firstGridDay = new Date(monthStart);
  firstGridDay.setDate(monthStart.getDate() - monthStart.getDay());

  const cells: CalendarDayCellModel[] = [];

  for (let index = 0; index < 42; index += 1) {
    const current = new Date(firstGridDay);
    current.setDate(firstGridDay.getDate() + index);
    const dayKey = toDayKey(current);
    const dayItems = workoutsByDay[dayKey] ?? [];
    const statuses = Array.from(new Set(dayItems.map((item) => item.primaryStatus))).sort(compareStatusPriority);

    cells.push({
      dayKey,
      dayNumber: current.getDate(),
      inCurrentMonth: current.getMonth() === visibleMonth.getMonth() && current.getFullYear() === visibleMonth.getFullYear(),
      isToday: dayKey === todayKey,
      isSelected: dayKey === selectedDayKey,
      indicators: statuses.slice(0, 2),
      extraCount: Math.max(dayItems.length - 2, 0),
      totalCount: dayItems.length,
    });
  }

  return cells;
}

export function pickDefaultSelectedDate(
  visibleMonth: Date,
  workoutsByDay: Record<string, CalendarWorkoutItem[]>,
  todayKey: string,
) {
  if (isSameMonth(visibleMonth, todayKey)) {
    return todayKey;
  }

  const monthKey = getMonthKey(visibleMonth);
  const workoutDay = Object.keys(workoutsByDay)
    .filter((dayKey) => dayKey.startsWith(monthKey))
    .sort()[0];

  if (workoutDay) {
    return workoutDay;
  }

  return `${monthKey}-01`;
}

import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import { readExecutionStatus, type ExecutionStatus } from '../../api/execution-status.ts';
import type { CalendarDayCellModel, CalendarRangeMode, CalendarWorkoutItem, CalendarWorkoutStatus } from './types';
import { getAthleteWorkoutOrigin, getRunOrigin, isRunningWorkoutSummary } from '../../utils/runningActivities.ts';
import { getLocale, t, tn } from '../../i18n/i18n.ts';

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

export function addDays(date: Date, delta: number) {
  const next = new Date(date);
  next.setDate(date.getDate() + delta);
  return next;
}

export function startOfWeek(date: Date) {
  return addDays(date, -date.getDay());
}

export function endOfWeek(date: Date) {
  return addDays(startOfWeek(date), 6);
}

export function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function endOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

export function addMonths(date: Date, delta: number) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

export function getMonthKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function getMonthLabel(date: Date) {
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(date);
}

export function getWeekdayLabels() {
  // Narrow weekday letters, Sunday first (2023-01-01 is a Sunday).
  return Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' }).format(new Date(2023, 0, 1 + index)));
}

function formatRangeDate(date: Date) {
  return new Intl.DateTimeFormat(getLocale(), {
    day: 'numeric',
    month: 'short',
  }).format(date);
}

export function getRangeLabel(rangeStart: Date, rangeEnd: Date, rangeMode: CalendarRangeMode) {
  if (rangeMode === 'month') {
    return getMonthLabel(addDays(rangeStart, 7));
  }

  return t('{start} to {end} {year}', { start: formatRangeDate(rangeStart), end: formatRangeDate(rangeEnd), year: rangeEnd.getFullYear() });
}

export function getRangeStepDays(rangeMode: CalendarRangeMode) {
  if (rangeMode === 'twoWeeks') return 14;
  if (rangeMode === 'fourWeeks') return 28;
  return 7;
}

export function getRangeModeLabel(rangeMode: CalendarRangeMode) {
  if (rangeMode === 'twoWeeks') return t('2 weeks');
  if (rangeMode === 'fourWeeks') return t('4 weeks');
  if (rangeMode === 'month') return t('Month');
  return t('1 week');
}

export function getRangeCellHeight(rangeMode: CalendarRangeMode) {
  if (rangeMode === 'month' || rangeMode === 'fourWeeks') return 'h-[56px] sm:h-[60px]';
  if (rangeMode === 'twoWeeks') return 'h-[64px] sm:h-[68px]';
  return 'h-[76px] sm:h-[82px]';
}

function compareStatusPriority(left: CalendarWorkoutStatus, right: CalendarWorkoutStatus) {
  const priority: Record<CalendarWorkoutStatus, number> = {
    completed: 0,
    scheduled: 1,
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

  const primaryStatus: CalendarWorkoutStatus = completed ? 'completed' : 'scheduled';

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
    origin: getAthleteWorkoutOrigin(workout),
    executionStatus: readExecutionStatus(workout),
    compliancePercent: toCompliancePercent(workout.compliance?.scorePercent, null),
    targetSummary: (workout.targetSummary || '').trim(),
  } satisfies CalendarWorkoutItem;
}

/** Whole-percent compliance from `scorePercent` (0–100) or a 0–1 `score`; null when absent. */
export function toCompliancePercent(scorePercent: number | null | undefined, score: number | null | undefined) {
  if (typeof scorePercent === 'number' && Number.isFinite(scorePercent)) {
    return Math.round(Math.min(Math.max(scorePercent, 0), 100));
  }

  if (typeof score === 'number' && Number.isFinite(score)) {
    return Math.round(Math.min(Math.max(score, 0), 1) * 100);
  }

  return null;
}

/** The athlete's local day of a run: D1 `localDate` first, then the legacy activity / UTC date. */
export function getRunDayKey(workout: Pick<WorkoutSummaryListItemDto, 'activityDate' | 'date'> & { localDate?: string | null }) {
  return toDayKey(workout.localDate || workout.activityDate || workout.date);
}

function normalizeCompletedWorkoutItem(workout: WorkoutSummaryListItemDto) {
  const displayDate = getRunDayKey(workout);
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
    origin: getRunOrigin(workout),
    executionStatus: readExecutionStatus(workout),
    compliancePercent: toCompliancePercent(null, workout.complianceScore),
    targetSummary: '',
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

  const runningCompletedWorkouts = Array.from(
    new Map(
      completedWorkouts
        .filter(isRunningWorkoutSummary)
        .filter((workout) => Boolean(workout.activityId?.trim()))
        .map((workout) => [workout.activityId, workout] as const),
    ).values(),
  );
  const completedByActivityId = new Map(runningCompletedWorkouts.map((item) => [item.activityId, item] as const));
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
      displayDate: getRunDayKey(completed) || item.displayDate,
      completedAt: completed.activityDate || completed.date || item.completedAt,
      distanceMeters: Number.isFinite(completed.totalDistanceKm) ? Math.round(completed.totalDistanceKm * 1000) : item.distanceMeters,
      durationSeconds: Number.isFinite(completed.totalTimeSeconds) ? completed.totalTimeSeconds : item.durationSeconds,
      avgPace: completed.avgPace || item.avgPace,
      avgHr: completed.avgHr || item.avgHr,
      comparisonAvailable: Boolean(item.comparisonAvailable && item.activityId && item.plannedWorkoutKey),
      origin: item.origin === 'planned' ? 'planned' : getRunOrigin(completed),
      executionStatus: item.executionStatus ?? readExecutionStatus(completed),
      compliancePercent: item.compliancePercent ?? toCompliancePercent(null, completed.complianceScore),
    };
  });

  const standaloneCompleted = runningCompletedWorkouts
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

function monthTransitionLabel(current: Date, rangeStart: Date) {
  if (current.getDate() === 1) {
    return current.toLocaleString(getLocale(), { month: 'short' });
  }

  if (current.getDate() === rangeStart.getDate() && current.getMonth() === rangeStart.getMonth()) {
    return current.toLocaleString(getLocale(), { month: 'short' });
  }

  return undefined;
}

const EXECUTION_STATUS_PRIORITY: Record<ExecutionStatus, number> = {
  completed: 0,
  partial: 1,
  missed: 2,
  planned: 3,
  unplanned: 4,
  cancelled: 5,
};

/** Distinct statuses of a day's items in display priority; items without a status are skipped. */
export function getDayExecutionStatuses(items: ReadonlyArray<Pick<CalendarWorkoutItem, 'executionStatus'>>) {
  return Array.from(
    new Set(items.map((item) => item.executionStatus).filter((status): status is ExecutionStatus => Boolean(status))),
  ).sort((left, right) => EXECUTION_STATUS_PRIORITY[left] - EXECUTION_STATUS_PRIORITY[right]);
}

/** Planned workouts first, then runs, then by title, so a day reads plan → execution. */
export function sortDayItems(items: CalendarWorkoutItem[]) {
  return items.slice().sort((left, right) => {
    const leftPlanned = left.assignedWorkoutId ? 0 : 1;
    const rightPlanned = right.assignedWorkoutId ? 0 : 1;
    if (leftPlanned !== rightPlanned) {
      return leftPlanned - rightPlanned;
    }

    return left.title.localeCompare(right.title);
  });
}

function createCell(
  current: Date,
  rangeStart: Date,
  anchorDate: Date,
  workoutsByDay: Record<string, CalendarWorkoutItem[]>,
  todayKey: string,
  selectedDayKey: string,
) {
  const dayKey = toDayKey(current);
  const dayItems = sortDayItems(workoutsByDay[dayKey] ?? []);
  const statuses = Array.from(new Set(dayItems.map((item) => item.primaryStatus))).sort(compareStatusPriority);

  return {
    dayKey,
    dayNumber: current.getDate(),
    inCurrentMonth: current.getMonth() === anchorDate.getMonth() && current.getFullYear() === anchorDate.getFullYear(),
    isToday: dayKey === todayKey,
    isSelected: dayKey === selectedDayKey,
    indicators: statuses.slice(0, 2),
    statuses: getDayExecutionStatuses(dayItems),
    items: dayItems,
    extraCount: Math.max(dayItems.length - 2, 0),
    totalCount: dayItems.length,
    monthLabel: monthTransitionLabel(current, rangeStart),
  } satisfies CalendarDayCellModel;
}

export function buildCalendarRangeGrid(
  anchorDate: Date,
  rangeMode: CalendarRangeMode,
  workoutsByDay: Record<string, CalendarWorkoutItem[]>,
  todayKey: string,
  selectedDayKey: string,
) {
  let rangeStart = startOfWeek(anchorDate);
  let rangeEnd = endOfWeek(anchorDate);

  if (rangeMode === 'twoWeeks') {
    rangeEnd = addDays(rangeStart, 13);
  } else if (rangeMode === 'fourWeeks') {
    rangeEnd = addDays(rangeStart, 27);
  } else if (rangeMode === 'month') {
    const monthStart = startOfMonth(anchorDate);
    const monthEnd = endOfMonth(anchorDate);
    rangeStart = startOfWeek(monthStart);
    rangeEnd = endOfWeek(monthEnd);
  }

  const cells: CalendarDayCellModel[] = [];
  let cursor = new Date(rangeStart);
  while (cursor <= rangeEnd) {
    cells.push(createCell(cursor, rangeStart, anchorDate, workoutsByDay, todayKey, selectedDayKey));
    cursor = addDays(cursor, 1);
  }

  return {
    rangeStart,
    rangeEnd,
    cells,
  };
}

export function pickSelectedDateForRange(
  currentSelectedDate: string,
  rangeStart: Date,
  rangeEnd: Date,
  workoutsByDay: Record<string, CalendarWorkoutItem[]>,
  todayKey: string,
) {
  const rangeStartKey = toDayKey(rangeStart);
  const rangeEndKey = toDayKey(rangeEnd);

  if (currentSelectedDate && currentSelectedDate >= rangeStartKey && currentSelectedDate <= rangeEndKey) {
    return currentSelectedDate;
  }

  if (todayKey >= rangeStartKey && todayKey <= rangeEndKey) {
    return todayKey;
  }

  const firstWorkoutDay = Object.keys(workoutsByDay)
    .filter((dayKey) => dayKey >= rangeStartKey && dayKey <= rangeEndKey)
    .sort()[0];

  if (firstWorkoutDay) {
    return firstWorkoutDay;
  }

  return rangeStartKey;
}

/** The grid's days in rows of seven (Sunday first). */
export function chunkCalendarWeeks<T>(cells: readonly T[]): T[][] {
  const weeks: T[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }
  return weeks;
}

function isRecordedRun(item: Pick<CalendarWorkoutItem, 'primaryStatus' | 'activityId'>) {
  return item.primaryStatus === 'completed' && Boolean(item.activityId);
}

function sumRunKm(items: readonly CalendarWorkoutItem[]) {
  const seen = new Set<string>();
  let meters = 0;
  items.forEach((item) => {
    if (!isRecordedRun(item) || seen.has(item.activityId!)) return;
    seen.add(item.activityId!);
    meters += item.distanceMeters && item.distanceMeters > 0 ? item.distanceMeters : 0;
  });
  return meters / 1000;
}

function formatKm(km: number) {
  return (Math.round(km * 10) / 10).toFixed(1);
}

export type CalendarWeekSummary = {
  weekStart: string;
  /** Recorded runs, each counted once. */
  distanceKm: number;
  /** Planned workouts in the week. */
  planned: number;
  /** Planned workouts done (completed or partial). */
  done: number;
  /** The whole week is after today. */
  isFuture: boolean;
};

export function summarizeCalendarWeek(cells: readonly CalendarDayCellModel[], todayKey: string): CalendarWeekSummary {
  const items = cells.flatMap((cell) => cell.items);
  const plans = new Map<string, CalendarWorkoutItem>();
  items.forEach((item) => {
    if (item.assignedWorkoutId && item.executionStatus !== 'cancelled') plans.set(item.assignedWorkoutId, item);
  });
  const done = Array.from(plans.values()).filter((item) => item.executionStatus === 'completed' || item.executionStatus === 'partial').length;
  const weekStart = cells[0]?.dayKey ?? '';
  return {
    weekStart,
    distanceKm: sumRunKm(items),
    planned: plans.size,
    done,
    isFuture: Boolean(weekStart) && weekStart > todayKey,
  };
}

/** "32.4 km" and "3/4 done" (or "4 planned" for a week ahead), plus a sentence for screen readers. */
export function formatCalendarWeekSummary(summary: CalendarWeekSummary) {
  const distance = summary.distanceKm > 0 ? `${formatKm(summary.distanceKm)} ${t('km')}` : summary.isFuture ? '' : `0 ${t('km')}`;
  const plan = summary.planned === 0
    ? null
    : summary.isFuture
      ? t('{count} planned', { count: summary.planned })
      : t('{done}/{planned} done', { done: summary.done, planned: summary.planned });
  const spokenDistance = summary.distanceKm > 0 ? t('{km} km run', { km: formatKm(summary.distanceKm) }) : t('no runs yet');
  const spokenPlan = summary.planned === 0
    ? t('nothing planned')
    : summary.isFuture
      ? t('{count} planned', { count: summary.planned })
      : tn(summary.planned, '{done} of {count} planned workout done', '{done} of {count} planned workouts done', { done: summary.done });
  return { distance, plan, label: t('Week total: {distance}, {plan}', { distance: spokenDistance, plan: spokenPlan }) };
}

/** Km for a day tile: recorded runs, else the plan's estimate with "~"; null on a rest day. */
export function getDayDistanceLabel(items: readonly CalendarWorkoutItem[]): string | null {
  const runKm = sumRunKm(items);
  if (runKm > 0) return formatKm(runKm);
  const plannedMeters = items
    .filter((item) => item.assignedWorkoutId && !isRecordedRun(item))
    .reduce((total, item) => total + (item.distanceMeters && item.distanceMeters > 0 ? item.distanceMeters : 0), 0);
  return plannedMeters > 0 ? `~${formatKm(plannedMeters / 1000)}` : null;
}

/** "8.2 km" for a recorded run, "~11.0 km" for a plan's estimate, null without a distance. */
export function getPillDistanceLabel(item: CalendarWorkoutItem): string | null {
  if (!item.distanceMeters || item.distanceMeters <= 0) return null;
  const km = `${formatKm(item.distanceMeters / 1000)} ${t('km')}`;
  return isRecordedRun(item) ? km : `~${km}`;
}

/**
 * The selected-day message. Nothing while the range is loading or failed (the screen shows the
 * loader or the error), so "No workouts in this range yet" never sits next to the loader.
 */
export function getSelectedDayEmptyMessage(state: { loading: boolean; error: boolean; dayCount: number; periodHasWorkouts: boolean }): string | null {
  if (state.loading || state.error || state.dayCount > 0) return null;
  return state.periodHasWorkouts ? t('Nothing planned or recorded on this day.') : t('No workouts in this range yet.');
}

/** The agenda's empty line, again only once loading is done. */
export function getAgendaEmptyMessage(state: { loading: boolean; error: boolean; count: number; emptyLabel: string }): string | null {
  if (state.loading || state.error || state.count > 0) return null;
  return state.emptyLabel;
}

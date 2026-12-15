import { t } from '../i18n/i18n.ts';
import type { AthleteWorkoutListItemDto, WorkoutDetailsDto, WorkoutSummaryListItemDto } from '../api/contracts';

export type RunOrigin = 'planned' | 'garmin';
/** 'imported' = the unplanned runs a past-runs import added (the caller checks the import id). */
export type WorkoutSourceFilter = 'coach' | 'all' | 'garmin' | 'imported';

const RUNNING_TYPE_PATTERN = /(^|_)(run|running)($|_)/;

function normalizeActivityType(value: string | null | undefined) {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function isRunningActivityType(value: string | null | undefined) {
  const normalized = normalizeActivityType(value);
  return Boolean(normalized && (normalized === 'treadmill' || RUNNING_TYPE_PATTERN.test(normalized)));
}

export function isRunningWorkoutSummary(workout: Pick<WorkoutSummaryListItemDto, 'sport'>) {
  return isRunningActivityType(workout.sport);
}

export function getRunOrigin(
  workout: Pick<WorkoutSummaryListItemDto | WorkoutDetailsDto, 'source' | 'isPlanned' | 'plannedWorkoutKey' | 'assignedWorkoutId'>,
): RunOrigin {
  if (workout.isPlanned || workout.plannedWorkoutKey || workout.assignedWorkoutId) {
    return 'planned';
  }

  const source = normalizeActivityType(workout.source);
  if (source.includes('planned') || source.includes('assigned')) {
    return 'planned';
  }

  return 'garmin';
}

export function getAthleteWorkoutOrigin(workout: AthleteWorkoutListItemDto): RunOrigin {
  if (workout.type === 'planned' || workout.plannedWorkoutKey || workout.assignedWorkoutId) {
    return 'planned';
  }

  const source = normalizeActivityType(workout.source);
  return source.includes('planned') || source.includes('assigned') ? 'planned' : 'garmin';
}

export function getRunOriginLabel(origin: RunOrigin) {
  return origin === 'planned' ? t('Planned') : t('Unplanned');
}

export function matchesWorkoutSource(origin: RunOrigin | undefined, source: WorkoutSourceFilter) {
  if (source === 'all') return true;
  return source === 'coach' ? origin === 'planned' : origin === 'garmin'; // 'garmin' and 'imported'
}

export function matchesWorkoutFilters(
  title: string,
  origin: RunOrigin | undefined,
  source: WorkoutSourceFilter,
  nameQuery: string,
) {
  const normalizedQuery = nameQuery.trim().toLowerCase();
  return matchesWorkoutSource(origin, source) &&
    (!normalizedQuery || title.toLowerCase().includes(normalizedQuery));
}

export function mergeRunningActivities<T>(
  canonicalRows: T[],
  completedWorkouts: WorkoutSummaryListItemDto[],
  getActivityId: (row: T) => string | null,
  mergeCompleted: (row: T, completed: WorkoutSummaryListItemDto) => T,
  toStandalone: (completed: WorkoutSummaryListItemDto) => T,
) {
  const runningCompleted = Array.from(
    new Map(
      completedWorkouts
        .filter(isRunningWorkoutSummary)
        .filter((workout) => Boolean(workout.activityId?.trim()))
        .map((workout) => [workout.activityId, workout] as const),
    ).values(),
  );
  const completedByActivityId = new Map(runningCompleted.map((item) => [item.activityId, item] as const));
  const representedActivityIds = new Set<string>();

  const merged = canonicalRows.map((row) => {
    const activityId = getActivityId(row);
    if (!activityId) return row;
    representedActivityIds.add(activityId);
    const completed = completedByActivityId.get(activityId);
    return completed ? mergeCompleted(row, completed) : row;
  });

  const standalone = runningCompleted
    .filter((workout) => !representedActivityIds.has(workout.activityId))
    .map(toStandalone);

  return [...merged, ...standalone];
}

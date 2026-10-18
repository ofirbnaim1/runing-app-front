import type { ExecutionStatus } from '../../api/execution-status';

export type CalendarWorkoutStatus = 'scheduled' | 'completed';

export type CalendarWorkoutActionType = 'viewDetails' | 'viewSchedule';

export type CalendarRangeMode = 'week' | 'twoWeeks' | 'fourWeeks' | 'month';

export type CalendarWorkoutItem = {
  id: string;
  title: string;
  primaryStatus: CalendarWorkoutStatus;
  scheduledDate: string | null;
  completedAt: string | null;
  displayDate: string | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  avgPace: string | null;
  avgHr: number | null;
  activityId: string | null;
  assignedWorkoutId: string | null;
  plannedWorkoutKey: string | null;
  actionType: CalendarWorkoutActionType;
  comparisonAvailable: boolean;
  origin: 'planned' | 'garmin';
  /** Backend executionStatus (read with readExecutionStatus); null when the API did not send one. */
  executionStatus: ExecutionStatus | null;
  /** D2 compliance score in whole percent, null when not available. */
  compliancePercent: number | null;
  /** Short step summary of a planned workout ("2 km easy / 3 x 2 km @ 4:20"), empty for runs. */
  targetSummary: string;
};

/** View of the athlete אימונים screen: the week, the month, or the history list. */
export type CalendarViewMode = 'week' | 'month' | 'list';

export type CalendarDayCellModel = {
  dayKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  indicators: CalendarWorkoutStatus[];
  /** Distinct execution statuses of the day's items, in display priority (completed first). */
  statuses: ExecutionStatus[];
  /** The day's items in display order (planned first, then runs). */
  items: CalendarWorkoutItem[];
  extraCount: number;
  totalCount: number;
  monthLabel?: string;
};

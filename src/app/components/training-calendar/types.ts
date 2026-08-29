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
};

export type CalendarDayCellModel = {
  dayKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  indicators: CalendarWorkoutStatus[];
  extraCount: number;
  totalCount: number;
  monthLabel?: string;
};

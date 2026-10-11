export type UnifiedWorkoutCardPreview = {
  id: string;
  title: string;
  date: string;
  status: 'scheduled' | 'completed';
  type: 'planned' | 'activity';
  distanceMeters: number | null;
  durationSeconds: number | null;
  avgPace: string;
  actualRunAvgPaceSecondsPerKm: number | null;
  avgHr: number | null;
  targetSummary: string;
  activityId: string | null;
  assignedWorkoutId: string | null;
  plannedWorkoutKey: string | null;
  comparisonAvailable: boolean;
  source: string;
  origin: 'planned' | 'garmin';
};

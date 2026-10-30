import type { ComplianceSummaryDto } from '../api/contracts';
import type { ExecutionStatus } from '../api/execution-status';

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
  /** Backend-computed (D1); read with readExecutionStatus(). */
  executionStatus?: ExecutionStatus | null;
  /** Athlete's local day (D1), when the API sends it. */
  localDate?: string | null;
  /** Activity start in UTC (D1). */
  startTimeUtc?: string | null;
  /** D2 compliance score as a whole percent, null when not evaluated. */
  complianceScorePercent?: number | null;
  /** D2 compliance summary from the athlete workout list. */
  compliance?: ComplianceSummaryDto | null;
  /** The coach marked this workout (or its run) reviewed. */
  reviewed?: boolean;
};

// GET /api/coach/day-report?date=yyyy-MM-dd (backend CoachDayReportController). Everything is
// computed by the backend at read time for the coach's active club.
import type { AthleteFeedbackDto, WorkoutComplianceSummaryDto } from './contracts';

export type CoachDayStatus = 'completed' | 'partial' | 'missed' | 'pending' | 'rest';
export type CoachDayFlag = 'pain' | 'high_rpe' | 'missed_key_session' | 'large_deviation' | 'easy_too_fast';

export interface CoachDayReportGroup {
  groupId: string;
  name: string;
}

export interface CoachDayReportSummary {
  athleteCount: number;
  athletesPlanned: number;
  completed: number;
  partial: number;
  missed: number;
  pending: number;
  rest: number;
  restWithRun: number;
  workoutsPlanned: number;
  workoutsDone: number;
  unplannedRunCount: number;
  flaggedCount: number;
  /** (completed + partial) / (completed + partial + missed), 0..1; null while nothing is settled. */
  completionRate: number | null;
  plannedKm: number;
  actualKm: number;
  unplannedKm: number;
  /** (actual - planned) / planned, percent, over the done workouts. */
  distanceDeviationPercent: number | null;
  avgComplianceScore: number | null;
}

export interface CoachDayWorkout {
  assignedWorkoutId: string;
  name: string;
  workoutType: string;
  isKeySession: boolean;
  /** completed | partial | missed | planned */
  executionStatus: string;
  plannedDistanceKm: number | null;
  plannedDurationSeconds: number | null;
  plannedAvgPaceSecondsPerKm: number | null;
  /** yyyy-MM-dd, only when the workout was planned for another day and its run was done on the report day. */
  plannedForDate?: string | null;
  activityId: string | null;
  actualDistanceKm: number | null;
  actualDurationSeconds: number | null;
  actualAvgPaceSecondsPerKm: number | null;
  actualAvgHr: number | null;
  distanceDeviationPercent: number | null;
  durationDeviationPercent: number | null;
  compliance: WorkoutComplianceSummaryDto | null;
  feedback: AthleteFeedbackDto | null;
  /** Coach only: an autofill easy or long run without a target, run faster than the athlete's Easy range. */
  easyTooFast?: boolean;
  /** Whether the coach opened this finished workout. Absent on an older backend (treated as seen). */
  coachSeen?: boolean;
  coachSeenAt?: string | null;
}

export interface CoachDayUnplannedRun {
  activityId: string;
  name: string;
  distanceKm: number;
  durationSeconds: number;
  avgPaceSecondsPerKm: number | null;
  avgHr: number | null;
  feedback: AthleteFeedbackDto | null;
  coachSeen?: boolean;
  coachSeenAt?: string | null;
}

export interface CoachDayAthlete {
  athleteId: string;
  displayName: string;
  email: string;
  /** Signed read URL of the athlete's photo; empty when there is none (older servers omit it). */
  profileImageUrl?: string;
  groupId: string | null;
  groupName: string | null;
  groupIds: string[];
  status: CoachDayStatus;
  hasKeySession: boolean;
  plannedKm: number;
  plannedDurationSeconds: number;
  actualKm: number;
  actualDurationSeconds: number;
  distanceDeviationPercent: number | null;
  durationDeviationPercent: number | null;
  complianceScore: number | null;
  painReported: boolean;
  maxRpe: number | null;
  flags: CoachDayFlag[];
  workouts: CoachDayWorkout[];
  unplannedRuns: CoachDayUnplannedRun[];
  unseenCompletedCount?: number;
}

export interface CoachDayReportResponse {
  clubId: string;
  date: string;
  today: string;
  isToday: boolean;
  isFuture: boolean;
  generatedAt: string;
  summary: CoachDayReportSummary;
  groups: CoachDayReportGroup[];
  athletes: CoachDayAthlete[];
}

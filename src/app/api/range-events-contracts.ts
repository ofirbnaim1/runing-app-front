// Contracts for shifting / deleting a date range of scheduled workouts, and for calendar events
// (races, notes, unavailable spans). Mirrors the backend DTOs (RangeAndEventRequests / Responses).

import type { PlanningOwnershipInput } from './planning-contracts';

// ---- Range operations: POST /api/coach/assignments/{shift,delete-range,range-undo} -----------------

export interface AssignmentRangeScope {
  /** Without athleteIds and groupId the whole club is affected. */
  athleteIds?: string[];
  groupId?: string;
  /** Inclusive yyyy-MM-dd; at most 8 weeks apart. */
  from: string;
  to: string;
}

export interface ShiftAssignmentRangeRequest extends PlanningOwnershipInput, AssignmentRangeScope {
  /** Non-zero, negative = earlier. */
  days: number;
  /** Counts only (use the .../preview paths for that). */
  dryRun?: boolean;
}

export interface DeleteAssignmentRangeRequest extends PlanningOwnershipInput, AssignmentRangeScope {
  dryRun?: boolean;
}

export interface UndoAssignmentRangeItem {
  assignedWorkoutId: string;
  athleteId: string;
  /** The date the workout had before the operation. */
  scheduledDate: string;
}

export interface AssignmentRangeUndo {
  operation: 'shift' | 'delete';
  items: UndoAssignmentRangeItem[];
}

export interface UndoAssignmentRangeRequest extends PlanningOwnershipInput, AssignmentRangeUndo {}

export interface AssignmentRangeItem {
  assignedWorkoutId: string;
  athleteId: string;
  name: string;
  fromDate: string;
  toDate?: string | null;
  wasOnGarmin: boolean;
}

export interface AssignmentRangeSkipped {
  assignedWorkoutId: string;
  athleteId: string;
  scheduledDate: string;
  reason: 'completed' | 'conflict' | string;
}

export interface AssignmentRangeFailure {
  assignedWorkoutId: string;
  athleteId: string;
  message: string;
}

export interface AssignmentRangeOperationResponse {
  batchId: string;
  operation: 'shift' | 'delete';
  dryRun: boolean;
  from: string;
  to: string;
  days: number;
  affectedCount: number;
  /** Completed / matched workouts that stay where they are. */
  skippedCompletedCount: number;
  /** Shift only: the day already holds the same workout. */
  skippedConflictCount: number;
  failedCount: number;
  garminUpdatedCount: number;
  items: AssignmentRangeItem[];
  skipped: AssignmentRangeSkipped[];
  failures: AssignmentRangeFailure[];
  /** Body for range-undo; null on a dry run or when nothing changed. */
  undo: AssignmentRangeUndo | null;
}

export interface UndoAssignmentRangeResponse {
  operation: 'shift' | 'delete';
  restoredCount: number;
  failedCount: number;
  failures: AssignmentRangeFailure[];
}

// ---- Calendar events: /api/coach/calendar-events, /api/athlete/calendar-events ----------------------

export type CalendarEventType = 'race' | 'note' | 'unavailable';
export type CalendarEventStatus = 'confirmed' | 'suggested';
export type RacePriority = 'A' | 'B' | 'C';
export type RaceGoalSource = 'suggestion' | 'athlete' | 'coach';
export type RaceGoalStatus = 'approved' | 'pending';

export interface CalendarEvent {
  eventId: string;
  clubId: string;
  /** Both empty: a club-wide event. */
  athleteId?: string | null;
  groupId?: string | null;
  type: CalendarEventType;
  title: string;
  date: string;
  endDate?: string | null;
  notes: string;
  racePriority?: RacePriority | null;
  distanceKm?: number | null;
  /** Race only: total climb of the course in metres; the forecast is slowed by it. */
  courseAscentM?: number | null;
  /** h:mm:ss or mm:ss. */
  goalTime?: string | null;
  status: CalendarEventStatus;
  /** Race only: the coach-approved goal. Race pacing (splits, the RACE workout) is built from it alone. */
  approvedGoalTime?: string | null;
  approvedGoalSeconds?: number | null;
  approvedGoalSource?: RaceGoalSource | null;
  /** Race only: 'pending' until the coach approves a goal. */
  goalStatus?: RaceGoalStatus | null;
  createdByRole: 'coach' | 'athlete' | string;
  /** ISO UTC, when the event was added. */
  createdAt?: string;
  /** Athlete route: the athlete may edit / delete it. */
  canEdit: boolean;
}

export interface CalendarEventInput {
  type: CalendarEventType;
  title?: string;
  date: string;
  endDate?: string | null;
  notes?: string;
  /** Coach only. */
  athleteId?: string | null;
  groupId?: string | null;
  racePriority?: RacePriority | null;
  distanceKm?: number | null;
  courseAscentM?: number | null;
  goalTime?: string | null;
  /** Coach only: confirms a suggested race. */
  status?: CalendarEventStatus;
}

export interface CalendarEventQuery {
  from?: string;
  to?: string;
  athleteId?: string;
  groupId?: string;
}

export interface CalendarEventListResponse {
  items: CalendarEvent[];
}

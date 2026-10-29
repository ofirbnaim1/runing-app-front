// Execution status of a planned workout or a synced run, computed by the backend when it builds
// the response (see the backend docs/api-contract.md, "D1 — Activity matching and execution status").
// The frontend reads it as-is: never derive it from `status` or from dates.
//
// Returned on: coach assignments and athlete planned workouts (AssignedWorkout), the athlete
// workout list, workout search / dashboard recent workouts, and workout details.

import { t } from '../i18n/i18n.ts';

export const EXECUTION_STATUSES = ['completed', 'partial', 'missed', 'planned', 'unplanned', 'cancelled'] as const;

export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];

// Getters translate on every read, so the labels follow the active language.
export const EXECUTION_STATUS_LABELS: Readonly<Record<ExecutionStatus, string>> = {
  get completed() { return t('Completed'); },
  get partial() { return t('Partial'); },
  get missed() { return t('Missed'); },
  get planned() { return t('Planned'); },
  get unplanned() { return t('Unplanned'); },
  get cancelled() { return t('Cancelled'); },
};

export function isExecutionStatus(value: unknown): value is ExecutionStatus {
  return typeof value === 'string' && (EXECUTION_STATUSES as readonly string[]).includes(value);
}

/** Normalises a raw API value ("Completed", " missed ") to an ExecutionStatus, or null when unknown/absent. */
export function normalizeExecutionStatus(value: unknown): ExecutionStatus | null {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return isExecutionStatus(normalized) ? normalized : null;
}

/**
 * Reads `executionStatus` from any API item (assignment, athlete workout item, workout search item,
 * workout details). Returns null when the item has no recognised status, e.g. an older backend.
 */
export function readExecutionStatus(item: unknown): ExecutionStatus | null {
  if (!item || typeof item !== 'object') {
    return null;
  }

  return normalizeExecutionStatus((item as { executionStatus?: unknown }).executionStatus);
}

/** A run's tag says only done or not done (2026-10-29): a partial run is tagged "Done", in its colour too. */
export function getTagStatus(status: ExecutionStatus): ExecutionStatus {
  return status === 'partial' ? 'completed' : status;
}

/** Display label for a status; a non-empty override (e.g. "Done", "5 of 6 reps") wins. */
export function getExecutionStatusLabel(status: ExecutionStatus, override?: string | null): string {
  const trimmed = override?.trim();
  return trimmed ? trimmed : EXECUTION_STATUS_LABELS[status];
}

/** Builds the `executionStatus` query value for list filters, e.g. ['completed', 'partial'] -> "completed,partial". */
export function toExecutionStatusFilter(statuses: readonly ExecutionStatus[]): string {
  return Array.from(new Set(statuses.filter(isExecutionStatus))).join(',');
}

import { apiClient } from './client';

// Minimal local view of the D3 roster (`GET /api/coach/roster`, see the backend docs/api-contract.md)
// used by the Groups & Club screen. Kept in its own file so it does not collide with the full
// roster types other screens may add to planning-contracts.ts; only the fields read here are typed.

export interface GroupsRosterAthlete {
  athleteId: string;
  /** Weekly execution (how well the done runs hit their targets). */
  weekCompliance: number | null;
  /** Weekly adherence (done / due); null while nothing is due. Optional for older backends. */
  weekAdherence?: number | null;
  doneCount?: number | null;
  missedCount?: number | null;
  dueCount?: number | null;
  garminStatus: 'connected' | 'needs_reconnect' | 'not_connected' | string | null;
}

export interface GroupsRosterGroup {
  groupId: string;
  name: string;
  athleteCount: number;
  /** Execution: mean of the members' weekCompliance. */
  compliance: number | null;
  /** Adherence: summed done / summed due; null while nothing is due. Optional for older backends. */
  adherence?: number | null;
  doneCount?: number | null;
  missedCount?: number | null;
  dueCount?: number | null;
}

export interface GroupsRosterResponse {
  weekStart: string;
  weekEnd: string;
  athletes: GroupsRosterAthlete[];
  groups: GroupsRosterGroup[];
}

/** Current-week roster (empty `weekStart` = the current local week). Callers hide the metrics when it fails. */
export async function getGroupsRoster() {
  const response = await apiClient.get<GroupsRosterResponse>('/api/coach/roster');
  return response.data;
}

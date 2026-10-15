import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Coach inbox (B5/B6): "who needs me today". Wrappers, the Today inbox on the hub, the roster
// week strip and key sessions. Pure logic is tested in utils/coachInbox and utils/weekStrip.

const read = (path: string) => readFileSync(path, 'utf8');

test('attention handled and key session wrappers follow the B5 contract', () => {
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /export async function markAttentionHandled\(payload: MarkAttentionHandledRequest\)/);
  assert.match(coach, /apiClient\.post<MarkAttentionHandledResponse>\('\/api\/coach\/attention\/handled', payload\)/);
  assert.match(coach, /export async function setKeySession\(assignedWorkoutId: string, payload: SetKeySessionRequest\)/);
  assert.match(coach, /apiClient\.put<AssignedWorkout>\(\s*`\/api\/coach\/assignments\/\$\{encodeURIComponent\(assignedWorkoutId\)\}\/key-session`,\s*payload,/);
  // They carry clubId / coachEmail in the body, so they sit before the session-scoped D3 section.
  assert.ok(coach.indexOf('export async function markAttentionHandled') < coach.indexOf('export async function getCoachDashboard'));
  assert.ok(coach.indexOf('export async function setKeySession') < coach.indexOf('export async function getCoachDashboard'));

  const contracts = read('src/app/api/planning-contracts.ts');
  assert.match(contracts, /export interface MarkAttentionHandledRequest extends PlanningOwnershipInput \{\s*athleteId: string;\s*reason: CoachAttentionReason;\s*handled: boolean;/);
  assert.match(contracts, /export interface MarkAttentionHandledResponse \{\s*athleteId: string;\s*reason: CoachAttentionReason;[\s\S]*?handledAt: string \| null;/);
  assert.match(contracts, /export interface SetKeySessionRequest extends PlanningOwnershipInput \{\s*isKeySession: boolean;/);
  assert.match(contracts, /isKeySession\?: boolean;\s*\}\s*export interface AssignmentGarminSendResponse/);
  assert.match(contracts, /export interface CoachAttentionItem \{\s*reason: CoachAttentionReason;[\s\S]*?occurredAt: string \| null;[\s\S]*?detail: string \| null;\s*handled: boolean;/);
  assert.match(contracts, /CoachRosterWeekDayStatus = 'done' \| 'partial' \| 'missed' \| 'planned' \| 'unplanned_run' \| 'rest'/);
  assert.match(contracts, /weekDays\?: CoachRosterWeekDay\[\] \| null;/);
  // Both the hub list and the roster carry the items and the handled reasons.
  assert.equal(contracts.match(/attentionItems\?: CoachAttentionItem\[\] \| null;/g)?.length, 2);
  assert.equal(contracts.match(/handledReasons\?: CoachAttentionReason\[\] \| null;/g)?.length, 2);
});

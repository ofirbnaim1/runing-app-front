import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const coach = readFileSync(resolve(process.cwd(), 'src/app/api/coach.ts'), 'utf8');
const contracts = readFileSync(resolve(process.cwd(), 'src/app/api/planning-contracts.ts'), 'utf8');

test('Library scheduling posts to the workout-template endpoints with the planned-workout body', () => {
  assert.match(coach, /export async function assignWorkoutTemplate\(templateId: string, payload: CreateWorkoutAssignmentRequest\)/);
  assert.match(coach, /apiClient\.post<WorkoutTemplateAssignmentResponse>\(\s*`\/api\/coach\/workout-templates\/\$\{templateId\}\/assignments`/);
  assert.match(coach, /export async function previewWorkoutTemplateAssignments\(templateId: string, payload: CreateWorkoutAssignmentRequest\)/);
  assert.match(coach, /apiClient\.post<WorkoutAssignmentPreviewListResponse>\(\s*`\/api\/coach\/workout-templates\/\$\{templateId\}\/assignment-preview`/);
  // The response is the planned-workout assignment list plus the snapshot id.
  assert.match(contracts, /export interface WorkoutTemplateAssignmentResponse extends ListResponse<AssignedWorkout> \{\s*plannedWorkoutId: string;\s*\}/);
});

test('planned workouts hide Library snapshots unless includeHidden is asked for', () => {
  assert.match(coach, /export async function getPlannedWorkouts\(clubId: string, options: PlannedWorkoutListOptions = \{\}\)/);
  assert.match(coach, /params: options\.includeHidden \? \{ clubId, includeHidden: true \} : \{ clubId \}/);
  assert.match(contracts, /hiddenFromLibrary\?: boolean;/);
  assert.match(contracts, /sourceTemplateId: string \| null;/);
});

test('copy week posts Sunday week starts and an optional scope', () => {
  assert.match(coach, /apiClient\.post<CopyAssignmentWeekResponse>\('\/api\/coach\/assignments\/copy-week', payload\)/);
  const request = contracts.slice(contracts.indexOf('export interface CopyAssignmentWeekRequest'));
  assert.match(request, /sourceWeekStart: string;\s*targetWeekStart: string;\s*athleteIds\?: string\[\];\s*groupId\?: string;/);
  const response = contracts.slice(contracts.indexOf('export interface CopyAssignmentWeekResponse'));
  assert.match(response, /assignmentBatchId: string \| null;\s*createdCount: number;\s*skippedCount: number;\s*items: AssignedWorkout\[\];\s*skipped: CopyAssignmentWeekSkippedItem\[\];/);
});

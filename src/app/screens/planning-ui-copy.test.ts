import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('planning screens remove obsolete helper and footer copy', () => {
  const planned = read('src/app/screens/PlanningPlannedWorkouts.tsx');
  const assignments = read('src/app/screens/PlanningAssignments.tsx');
  const templates = read('src/app/screens/PlanningTemplates.tsx');

  assert.equal(planned.includes('Athlete-specific estimates are shown when scheduling this workout.'), false);
  assert.equal(templates.includes('Athlete-specific estimates are shown when scheduling this workout.'), false);
  assert.equal(planned.includes('Estimated from planned duration and pace targets.'), false);
  assert.equal(assignments.includes('Estimated from planned duration and pace targets.'), false);
});

test('post-schedule modal keeps key actions while removing noisy success copy', () => {
  const planned = read('src/app/screens/PlanningPlannedWorkouts.tsx');

  assert.equal(planned.includes('assignment created.'), false);
  assert.equal(planned.includes('assignments created.'), false);
  assert.equal(planned.includes('Send to Garmin uses the same manual delivery action as the assignments screen.'), false);
  assert.equal(planned.includes('Workout scheduled.'), true);
  assert.equal(planned.includes('Later'), true);
  assert.equal(planned.includes('Send to Garmin now'), true);
});

test('planned workout creation is guarded in direct and auto-schedule flows', () => {
  const planned = read('src/app/screens/PlanningPlannedWorkouts.tsx');
  const templates = read('src/app/screens/PlanningTemplates.tsx');

  assert.equal(planned.includes('autoScheduleGateRef.current.run'), true);
  assert.equal(planned.includes('handledAutoScheduleRequestIdsRef.current.has(clientRequestId)'), true);
  assert.equal(planned.includes('handledAutoScheduleRequestIdsRef.current.add(clientRequestId)'), true);
  assert.equal(planned.includes('clientRequestId: createRequestIdRef.current'), true);
  assert.equal(planned.includes('clientRequestId,'), true);
  assert.equal(templates.includes('saveGateRef.current.run'), true);
  assert.equal(templates.includes('clientRequestId: createRequestIdRef.current'), true);
  assert.equal(templates.includes('createRequestId: globalThis.crypto.randomUUID()'), true);
});

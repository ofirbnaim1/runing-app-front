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
  assert.equal(templates.includes('createRequestId: createClientId()'), true);
  assert.equal(templates.includes('globalThis.crypto.randomUUID()'), false);
  assert.equal(planned.includes('globalThis.crypto.randomUUID()'), false);
});

test('athlete repeat cards use simple nesting without rails or numeric chips', () => {
  const presentation = read('src/app/components/planning/AssignedWorkoutPresentation.tsx');

  assert.equal(presentation.includes('before:absolute'), false);
  assert.equal(presentation.includes('absolute bottom-3 left-0 top-3'), false);
  assert.equal(presentation.includes('orderLabel'), false);
});

test('home metrics use consistent non-hero typography', () => {
  const home = read('src/app/screens/Home.tsx');

  assert.equal(home.includes("HOME_METRIC_VALUE_CLASS = 'text-lg font-semibold tabular-nums text-white'"), true);
  assert.equal(home.includes("HOME_PERSONAL_BEST_VALUE_CLASS = 'text-base font-semibold tabular-nums text-zinc-100'"), true);
  assert.equal(home.includes('text-2xl font-bold text-white'), false);
  assert.equal(home.includes('font-mono text-sm font-semibold'), false);
});

test('shared shell reserves viewport-bottom navigation space', () => {
  const routes = read('src/app/routes.tsx');
  const styles = read('src/styles/index.css');
  const navigation = read('src/app/components/BottomNav.tsx');

  assert.equal(routes.includes('app-shell-with-bottom-nav'), true);
  assert.equal(styles.includes('padding-bottom: calc(5rem + env(safe-area-inset-bottom));'), true);
  assert.equal(navigation.includes('fixed inset-x-0 bottom-0'), true);
});

test('workout table fills the card with the Option B summary layout', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');

  assert.equal(details.includes('overflow-hidden rounded-xl'), true);
  assert.equal(details.includes('w-full table-fixed text-sm'), true);
  assert.equal(details.includes('data-layout="option-b"'), true);
  assert.equal(details.includes('data-testid="workout-step-type-filter"'), true);
  assert.equal(details.includes('data-testid={`workout-step-expand-${group.stepIndex}`}'), true);
  assert.equal(details.includes('summaryMetrics.avgPaceLabel'), true);
});

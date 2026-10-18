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

test('the schedule done step keeps key actions while removing noisy success copy', () => {
  // The post-schedule step now lives in the one schedule dialog.
  const dialog = read('src/app/components/planning/ScheduleWorkoutDialog.tsx');

  assert.equal(dialog.includes('assignment created.'), false);
  assert.equal(dialog.includes('assignments created.'), false);
  assert.equal(dialog.includes('Send to Garmin uses the same manual delivery action as the assignments screen.'), false);
  assert.equal(dialog.includes('Workout scheduled.'), true);
  assert.equal(dialog.includes('Later'), true);
  assert.equal(dialog.includes('Send to Garmin now'), true);
});

test('planned workout creation is guarded, and scheduling no longer creates planned copies', () => {
  const planned = read('src/app/screens/PlanningPlannedWorkouts.tsx');
  const templates = read('src/app/screens/PlanningTemplates.tsx');
  const dialog = read('src/app/components/planning/ScheduleWorkoutDialog.tsx');

  // The Library hand-off that created a planned copy per schedule is gone.
  assert.equal(planned.includes('autoScheduleGateRef'), false);
  assert.equal(planned.includes('handledAutoScheduleRequestIdsRef'), false);
  assert.equal(planned.includes('clientRequestId: createRequestIdRef.current'), true);
  assert.equal(dialog.includes('submitGateRef.current.run'), true);
  assert.equal(dialog.includes('createPlannedWorkout'), false);
  assert.equal(templates.includes('saveGateRef.current.run'), true);
  assert.equal(templates.includes('clientRequestId: createRequestIdRef.current'), true);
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

  // Glass: same non-hero sizes, tabular numbers via g-num and Glass text tokens.
  // Personal bests left Home (they live in "Me"); no local metric typography remains to guard.
  assert.equal(home.includes('HOME_PERSONAL_BEST_VALUE_CLASS'), false);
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

test('workout table uses the full-width V2 Main Set layout', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');

  assert.equal(details.includes('data-testid="workout-details-v2"'), true);
  assert.equal(details.includes('max-w-[1520px]'), true);
  const card = read('src/app/components/workouts/PlannedVsActualCard.tsx');
  assert.equal(card.includes('data-layout="v2-main-set"'), true);
  assert.equal(card.includes('data-testid={`workout-step-expand-${block.stepIndex}`}'), true);
  assert.equal(details.includes('data-testid="supporting-phases-summary"'), true);
});

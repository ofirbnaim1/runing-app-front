import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the coach hub no longer sends coaches to Planned Workouts; the old path redirects to the Library', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  const routes = read('src/app/routes.tsx');

  assert.equal(hub.includes('/planning/planned-workouts'), false);
  assert.equal(hub.includes('Planned Workouts'), false);
  assert.equal(hub.includes('getPlannedWorkouts'), false);
  // "New workout" opens the Library builder from the top bar.
  assert.match(hub, /<Link className="g-btn g-btn-accent g-btn-sm" to="\/planning\/templates" state=\{NEW_LIBRARY_WORKOUT_STATE\}>\{t\('New workout'\)\}<\/Link>/);
  // The tool cards and quick actions are gone: the menu already leads to those screens.
  assert.equal(hub.includes('Workout Library'), false);
  assert.equal(hub.includes('Scheduled Workouts'), false);

  assert.doesNotMatch(routes, /path: "\/planning\/planned-workouts"/);
  assert.doesNotMatch(routes, /PlanningPlannedWorkouts/);
});

test('Scheduled Workouts schedules from the Library through the one dialog', () => {
  const scheduled = read('src/app/screens/PlanningAssignments.tsx');

  assert.match(scheduled, /<ScheduleWorkoutDialog\s+open=\{createOpen\}/);
  assert.match(scheduled, /source=\{null\}\s+workoutOptions=\{libraryOptions\}/);
  assert.match(scheduled, /\.map\(scheduleSourceFromTemplate\)/);
  assert.match(scheduled, /getWorkoutTemplates\(clubId\)/);
  // Estimates for older rows still find their (hidden) planned workout.
  assert.match(scheduled, /getPlannedWorkouts\(clubId, \{ includeHidden: true \}\)/);
  // The old planned-workout picker and its second preview are gone.
  assert.equal(scheduled.includes('Select planned workout'), false);
  assert.equal(scheduled.includes('previewPlannedWorkoutAssignments'), false);
  assert.equal(scheduled.includes('assignPlannedWorkout'), false);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the coach hub no longer sends coaches to Planned Workouts; the route stays for old links', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  const routes = read('src/app/routes.tsx');

  assert.equal(hub.includes('/planning/planned-workouts'), false);
  assert.equal(hub.includes('Planned Workouts'), false);
  assert.equal(hub.includes('getPlannedWorkouts'), false);
  // "New workout" opens the Library builder (topbar and quick action).
  assert.match(hub, /<Link className="g-btn g-btn-accent g-btn-sm" to="\/planning\/templates" state=\{NEW_LIBRARY_WORKOUT_STATE\}>\{t\('New workout'\)\}<\/Link>/);
  assert.match(hub, /\{ key: 'new', label: tk\('New workout'\), path: '\/planning\/templates', state: NEW_LIBRARY_WORKOUT_STATE,/);
  assert.match(hub, /<Link key=\{action\.key\} to=\{action\.path\} state=\{action\.state\}/);
  // One glossary on the hub cards.
  assert.match(hub, /title: tk\('Workout Library'\)/);
  assert.match(hub, /title: tk\('Scheduled Workouts'\)/);
  assert.equal(/planned workouts/i.test(hub.slice(hub.indexOf('const baseCards'), hub.indexOf('type DashboardState'))), false);

  assert.match(routes, /path: "\/planning\/planned-workouts",\s*element: <CoachRoute><PlanningPlannedWorkouts \/><\/CoachRoute>/);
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

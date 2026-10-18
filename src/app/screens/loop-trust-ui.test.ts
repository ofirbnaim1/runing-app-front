import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('planned workout screen shows Garmin delivery under the header, with the action for athletes only', () => {
  const source = read('src/app/screens/ScheduledWorkoutDetails.tsx');

  assert.match(source, /resolveDeliveryStatusUi\(workout, \{ audience: isAthlete \? 'athlete' : 'coach' \}\)/);
  assert.match(source, /<GarminDeliveryStatus delivery=\{delivery\} onAction=\{isAthlete \? \(path\) => navigate\(path\) : undefined\} \/>/);

  const header = source.indexOf('<PageHeader');
  const deliveryTile = source.indexOf('<GarminDeliveryStatus');
  const grid = source.indexOf('lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]');
  assert.ok(header > -1 && header < deliveryTile && deliveryTile < grid, 'delivery tile sits between the header and the content grid');

  // Athletes never see the raw backend error.
  assert.equal(source.includes('lastDeliveryError'), false);
  assert.equal(/on your watch/i.test(source), false);
});

test('planned workout screen shows the coach note once, in the side column after the steps', () => {
  const source = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  const note = source.indexOf('id="coach-note-title"');
  const structure = source.indexOf('id="workout-structure-title"');

  assert.equal(source.split('id="coach-note-title"').length - 1, 1, 'one coach note');
  assert.ok(note > structure, 'the note follows the profile and steps (side column on desktop)');
  assert.match(source, /const notes = normalizeBlockText\(workout\.notes\)/);
});

test('scheduled workouts show the coach reason for a failed send, with raw text only as technical detail', () => {
  const source = read('src/app/screens/PlanningAssignments.tsx');

  assert.match(source, /const deliveryBadge = resolveCoachDeliveryBadge\(assignment\)/);
  assert.match(source, /<ToneBadge tone=\{deliveryBadge\.tone\}[^>]*>\s*\{deliveryBadge\.label\}\s*<\/ToneBadge>/);
  assert.match(source, /<summary className="inline-flex min-h-11[^"]*\">\{t\('Technical detail'\)\}<\/summary>\s*<p[^>]*>\{deliveryBadge\.technicalDetail\}<\/p>/);
  assert.equal(source.includes('Garmin: {deliveryStatusLabel'), false);

  // Send notices use the code-mapped wording instead of the backend's developer text.
  assert.match(source, /setError\(formatCoachDeliveryFailure\(response\.lastDeliveryErrorCode\)\)/);
  assert.match(source, /message: describeCoachDeliveryFailure\(response\.lastDeliveryErrorCode\)\.label/);
  assert.equal(source.includes('response.error ||'), false);
});

test('the send from the schedule dialog uses the coach failure wording too', () => {
  const source = read('src/app/components/planning/ScheduleWorkoutDialog.tsx');

  assert.match(source, /message: describeCoachDeliveryFailure\(response\.lastDeliveryErrorCode\)\.label/);
  assert.equal(source.includes('response.error ||'), false);
});

test('scheduled workout rows open their detail through a real link, keeping the row actions usable', () => {
  const source = read('src/app/screens/PlanningAssignments.tsx');

  assert.match(source, /import \{[^}]*\bLink\b[^}]*\} from 'react-router'/);
  assert.match(source, /const rowLink = resolveAssignmentRowLink\(assignment, clubId, undefined, athlete \? athleteDisplay\(athlete\) : undefined\)/);
  assert.match(source, /<Link\s+to=\{rowLink\.to\}\s+state=\{rowLink\.state\}/);
  assert.match(source, /after:absolute after:inset-0/);
  assert.match(source, /<span className="sr-only">, \{t\(rowLink\.label\)\.toLowerCase\(\)\}<\/span>/);
  // The card is the positioning context; the action buttons and the technical detail sit above the link overlay.
  assert.match(source, /<li key=\{actionMenuId\} className="[^"]*\brelative\b/);
  assert.match(source, /<div className="relative z-10 flex w-full flex-wrap items-center justify-start gap-2/);
  assert.match(source, /<details className="[^"]*relative z-10/);
  // "Reschedule" is now "Move to…" (a day picker).
  for (const action of ['Send to Garmin', 'Send all to Garmin', 'Move to…', 'Cancel workout']) {
    assert.ok(source.includes(action), action);
  }
  // No click handlers on non-interactive elements.
  assert.equal(/<(li|div)[^>]*onClick=/.test(source), false);
});

test('run and planned workout details accept Scheduled Workouts as a Back origin', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');
  const scheduled = read('src/app/screens/ScheduledWorkoutDetails.tsx');

  assert.match(details, /allowedOrigins=\{\[[^\]]*\{ to: '\/planning\/assignments', label: t\('Calendar'\) \}\]\}/);
  assert.match(scheduled, /const BACK_ORIGINS = \[[\s\S]*?\{ to: '\/planning\/assignments', label: GLOSSARY\.calendar \},[\s\S]*?\];/);
  assert.equal(scheduled.split('allowedOrigins={BACK_ORIGINS}').length - 1, 3);
});

test('Schedule workout on an athlete page opens the Library with that athlete preselected', () => {
  const athleteView = read('src/app/screens/PlanningAthleteView.tsx');
  const library = read('src/app/screens/PlanningTemplates.tsx');
  const planned = read('src/app/screens/PlanningPlannedWorkouts.tsx');

  assert.match(athleteView, /const assignWorkoutPath = buildAssignWorkoutPath\(isAthleteMode \? selectedAthleteId : ''\)/);
  assert.equal(athleteView.split("to={assignWorkoutPath}>{t('Schedule workout')}</Link>").length - 1, 2);
  assert.equal(athleteView.includes('Assign workout'), false);
  assert.equal(athleteView.includes('to="/planning/planned-workouts"'), false);
  // The phone button is a full 44px button.
  assert.match(athleteView, /<Link className="g-btn g-btn-accent lg:hidden" to=\{assignWorkoutPath\}>/);

  // The Library reads ?athleteId= and hands it to the schedule dialog.
  assert.match(library, /const requestedAthleteId = readAssignAthleteId\(location\.search\)/);
  assert.match(library, /findPreselectedAthlete\(athletes, requestedAthleteId\)/);
  assert.match(library, /initialAthleteId=\{preselectedAthlete\?\.athleteId\}/);
  assert.match(library, /Choose a workout to schedule for \{name\}\./);

  // Old ?athleteId= links to Planned Workouts still open the schedule dialog with the athlete chosen.
  assert.match(planned, /const requestedAthleteId = readAssignAthleteId\(location\.search\)/);
  assert.match(planned, /findPreselectedAthlete\(athletes, requestedAthleteId\)/);
  assert.match(planned, /initialAthleteId=\{preselectedAthlete\?\.athleteId\}/);
  assert.match(planned, /Choose a workout to schedule for \{name\}\./);
  // Nothing rewrites the URL any more, so the athlete stays in it.
  assert.equal(planned.includes('navigate('), false);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('coach D3/D5 wrappers rely on the session club scope and never send a clubId', () => {
  const coach = read('src/app/api/coach.ts');
  const section = coach.slice(coach.indexOf('export async function getCoachDashboard'));
  assert.ok(section.length > 0);
  assert.doesNotMatch(section, /clubId/);
  assert.match(section, /'\/api\/coach\/dashboard'/);
  assert.match(section, /'\/api\/coach\/roster'/);
  assert.match(section, /\/weekly-summary`/);
  assert.match(section, /\/training-profile`/);
  assert.match(section, /\/hr-zones`/);
  assert.match(section, /\/training-load`/);
  assert.match(section, /apiClient\.put<AssignedWorkout>\(\s*`\/api\/coach\/assignments\/\$\{encodeURIComponent\(assignedWorkoutId\)\}\/activity`/);
  assert.match(section, /apiClient\.delete<AssignedWorkout>\(\s*`\/api\/coach\/assignments\/\$\{encodeURIComponent\(assignedWorkoutId\)\}\/activity`/);
});

test('hub, roster and athlete view render a neutral state when an endpoint is not deployed', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(hub, /isEndpointUnavailable\(error\)/);
  assert.match(hub, /Team overview is not available yet/);
  assert.match(roster, /isEndpointUnavailable\(err\)/);
  assert.match(roster, /Weekly stats \(distance, done, on target, Garmin status\) are not available yet/);
  assert.match(view, /isEndpointUnavailable\(err\) \? \{ status: 'unavailable' \}/);
});

test('roster keeps athlete create, edit and delete and filters groups on the client', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  // One request for the chosen week (none for the current week, so the backend picks the local week).
  assert.match(roster, /getCoachRoster\(weekStart === currentWeekStart \? \{\} : \{ weekStart \}\)/);
  assert.match(roster, /filterRosterRows\(rosterRows, \{ search: rosterSearch, view: rosterView, groupId: activeGroupId \}\)/);
  // C3: edit and delete moved into the row's menu; no row carries a delete button of its own.
  assert.match(roster, /label: t\('Edit'\), onSelect: \(\) => openEdit\(athlete\)/);
  assert.match(roster, /label: t\('Delete'\), onSelect: \(\) => setDeleteTarget\(athlete\), destructive: true/);
  assert.doesNotMatch(roster, /Trash2/);
  assert.match(roster, /g-table-scroll/);
  assert.match(roster, /aria-sort=/);
});

test('coach athlete view wires the zone editor and the manual unlink with backend calls; no manual link', () => {
  const insights = read('src/app/components/coach/CoachAthleteInsights.tsx');
  assert.match(insights, /validateZoneEditor\(rows\)/);
  assert.match(insights, /updateCoachAthleteHrZones\(athleteId, validation\.payload\)/);
  assert.match(insights, /resetCoachAthleteHrZones\(athleteId\)/);
  assert.match(insights, /Reset to calculated/);
  assert.doesNotMatch(insights, /\blinkAssignmentActivity|\blinkTarget|Link a run/);
  assert.doesNotMatch(read('src/app/components/coach/athlete-view/AthleteWeekDays.tsx'), /Link a run|onLink\b/);
  assert.match(insights, /unlinkAssignmentActivity\(unlinkTarget\.assignedWorkoutId\)/);
  assert.match(insights, /<StatusBadge status=\{row\.status\}/);
});

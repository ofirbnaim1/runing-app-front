import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { effectiveView, resolveInitialView, viewOptionsFor } from './scheduling-views.ts';
import { flattenUnplannedRuns, unplannedDays } from './unplanned-runs.ts';

test('both layouts have the board and the list; the old week view is gone', () => {
  assert.deepEqual(viewOptionsFor(true), ['athletes', 'list']);
  assert.deepEqual(viewOptionsFor(false), ['athletes', 'list']);
});

test('the board is the default everywhere and a legacy week link opens it', () => {
  assert.equal(resolveInitialView(null, true), 'athletes');
  assert.equal(resolveInitialView(null, false), 'athletes');
  assert.equal(resolveInitialView('board', false), 'athletes');
  assert.equal(resolveInitialView('list', true), 'list');
  assert.equal(effectiveView('board', true), 'athletes');
  assert.equal(effectiveView('board', false), 'athletes');
  assert.equal(effectiveView('list', false), 'list');
});

test('unplanned filter loads the last 14 days by default and never more than 31', () => {
  const today = '2026-10-18';
  const def = unplannedDays('', '', today);
  assert.equal(def.days.length, 14);
  assert.equal(def.days[0], today);
  const wide = unplannedDays('2026-01-01', '', today);
  assert.equal(wide.days.length, 31);
  assert.equal(wide.clamped, true);
  assert.deepEqual(unplannedDays('2026-10-25', '', today).days, []);
  assert.equal(unplannedDays('2026-10-01', '2026-10-03', today).days.length, 3);
});

test('unplanned runs flatten across days with the athlete and group filters', () => {
  const athlete = (id: string, groupIds: string[], runs: string[]) => ({
    athleteId: id, displayName: `A${id}`, email: `${id}@x.com`, groupId: groupIds[0] ?? null, groupIds,
    unplannedRuns: runs.map((r) => ({ activityId: r, name: r, distanceKm: 5, durationSeconds: 1500, avgPaceSecondsPerKm: 300, avgHr: null, feedback: null })),
  });
  const reports = [
    { date: '2026-10-16', athletes: [athlete('1', ['g'], ['r1']), athlete('2', [], ['r2'])] },
    { date: '2026-10-17', athletes: [athlete('1', ['g'], ['r3'])] },
  ] as never;
  assert.deepEqual(flattenUnplannedRuns(reports).map((r) => r.run.activityId), ['r3', 'r1', 'r2']);
  assert.deepEqual(flattenUnplannedRuns(reports, { athleteId: '2' }).map((r) => r.run.activityId), ['r2']);
  assert.deepEqual(flattenUnplannedRuns(reports, { groupId: 'g' }).map((r) => r.run.activityId), ['r3', 'r1']);
});

test('the screen wires the desktop views and the unplanned status filter', () => {
  const screen = readFileSync(new URL('../../screens/PlanningAssignments.tsx', import.meta.url), 'utf8');
  assert.match(screen, /viewOptionsFor\(isDesktop\)/);
  assert.match(screen, /value: 'unplanned', label: tk\('Unplanned'\)/);
  assert.match(screen, /<UnplannedRunsList/);
  assert.doesNotMatch(screen, /ריצה חופשית|Free run|ריצת Garmin/);
});

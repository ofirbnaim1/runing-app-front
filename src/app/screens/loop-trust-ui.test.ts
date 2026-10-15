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

test('planned workout screen shows the coach note above the steps', () => {
  const source = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  const note = source.indexOf('id="coach-note-title"');
  const structure = source.indexOf('id="workout-structure-title"');

  assert.equal(source.split('id="coach-note-title"').length - 1, 1, 'one coach note');
  assert.ok(note > -1 && note < structure, 'coach note comes before the workout structure');
  assert.match(source, /const notes = normalizeBlockText\(workout\.notes\)/);
});

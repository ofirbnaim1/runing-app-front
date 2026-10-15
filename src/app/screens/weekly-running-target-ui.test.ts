import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('athlete Home shows target, completed, and remaining without inventing a target', () => {
  const source = read('src/app/screens/Home.tsx');
  const helpers = read('src/app/utils/homeWeek.ts');
  // The This week ring: completed km against the target only when the athlete has one.
  assert.match(source, /targetKm: weeklyTarget\?\.hasTarget \? weeklyTarget\.targetKm : null/);
  assert.match(source, /completedKm: weeklyTarget\?\.completedKm \?\? weeklyTotals\.totalDistanceKm/);
  assert.match(helpers, /km to go/);
  assert.match(helpers, /No weekly target set/);
});

test('coach athlete overview edits only the current weekly target with bounded validation', () => {
  const source = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(source, /Current week · Sunday-Saturday/);
  assert.match(source, /updateAthleteWeeklyRunningTarget/);
  assert.match(source, /value <= 0 \|\| value > 300/);
  assert.doesNotMatch(source, /weekly-target-date-picker/);
});

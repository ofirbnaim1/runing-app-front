import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('athlete Home shows target, completed, and remaining without inventing a target', () => {
  const source = read('src/app/screens/Home.tsx');
  assert.match(source, /Weekly Running Target/);
  assert.match(source, /weeklyTarget\?\.hasTarget/);
  assert.match(source, /Not set/);
  assert.match(source, /Completed/);
  assert.match(source, /Remaining/);
});

test('coach athlete overview edits only the current weekly target with bounded validation', () => {
  const source = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(source, /Current week · Sunday-Saturday/);
  assert.match(source, /updateAthleteWeeklyRunningTarget/);
  assert.match(source, /value <= 0 \|\| value > 300/);
  assert.doesNotMatch(source, /weekly-target-date-picker/);
});

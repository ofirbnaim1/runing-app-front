import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the athlete workout page has no "link a run" prompt or run picker', () => {
  const screen = readFileSync('src/app/screens/ScheduledWorkoutDetails.tsx', 'utf8');
  assert.doesNotMatch(screen, /Ran this workout without the watch plan/);
  assert.doesNotMatch(screen, /t\('Link a run'\)/);
  assert.doesNotMatch(screen, /pickerOpen|\blinkMyPlannedWorkoutActivity/);
  const he = readFileSync('src/app/i18n/he/planning.ts', 'utf8');
  assert.doesNotMatch(he, /רצתם את האימון הזה בלי תוכנית בשעון/);
});

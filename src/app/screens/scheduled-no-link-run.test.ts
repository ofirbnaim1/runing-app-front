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

// Owner 2026-12-25: "הריצה שלך · אפשר להריץ אותו משעון Garmin כשהמאמן/ת שלחו אותו לשם…" — not for athletes (nor the coach).
test('the workout page has no "run it from your Garmin watch" hint, and no empty "your run" card', () => {
  const screen = readFileSync('src/app/screens/ScheduledWorkoutDetails.tsx', 'utf8');
  assert.doesNotMatch(screen, /Run it from your Garmin watch/);
  assert.match(screen, /linkedActivityId \|\| !isAthlete \|\| workout\.canMoveToToday \|\| linkError \?/);
  const he = readFileSync('src/app/i18n/he/planning.ts', 'utf8');
  assert.doesNotMatch(he, /אפשר להריץ אותו משעון Garmin/);
});

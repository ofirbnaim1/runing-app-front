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

// Owner 2026-12-26 (Yuval, EASY·50m·~7.6K with a chip EASY·50m·~9.1KM): the athlete gets no code chip, only the name.
test('the athlete sees no workout-code chip on the workout page or the workouts card; the coach still does', () => {
  const screen = readFileSync('src/app/screens/ScheduledWorkoutDetails.tsx', 'utf8');
  assert.match(screen, /\{!isAthlete \? <WorkoutCodeChip code=\{workout\.code\} wrap \/> : null\}/);
  assert.doesNotMatch(screen, /isAthleteShortName/);
  const card = readFileSync('src/app/components/week/WeekEntryCard.tsx', 'utf8');
  assert.doesNotMatch(card, /WorkoutCodeChip/);
});

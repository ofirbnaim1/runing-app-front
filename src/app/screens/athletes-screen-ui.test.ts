import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Athletes has Roster, Groups and Payments tabs that reuse the existing panels', () => {
  const screen = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(screen, /resolveAthletesTab\(/);
  assert.match(screen, /<PlanningPaymentsPanel \/>/);
  assert.match(screen, /<PlanningGroupsPanel \/>/);
  // A tap on a group card opens the roster filtered to it.
  assert.match(screen, /searchParams\.get\('group'\)/);
  assert.match(screen, /ChipDock|AppSelect/);
  assert.doesNotMatch(screen, /<select/);
});

test('the new athlete sheet is three steps and asks the optional gender', () => {
  const screen = read('src/app/screens/PlanningAthletes.tsx');
  const sheet = read('src/app/components/coach/NewAthleteSheet.tsx');
  assert.match(sheet, /t\('Details'\), \(\) => t\('Group'\), \(\) => t\('Invite'\)|STEP_LABELS/);
  assert.match(screen, /<GenderField value=\{form\.gender\}/);
  assert.match(screen, /form\.gender \? \{ gender: form\.gender \}/);
  assert.match(sheet, /buildInviteMessage/);
});

test('the payment dot is coach-only: no amounts, never imported by athlete screens', () => {
  const parts = read('src/app/components/coach/AthleteRosterParts.tsx');
  assert.doesNotMatch(parts, /formatMoney|\.due|\.paid\b/);
  for (const file of ['Home', 'Workouts', 'Progress', 'Me', 'TrainingCalendar']) {
    assert.doesNotMatch(read(`src/app/screens/${file}.tsx`), /AthleteRosterParts|fetchPaymentsMonth/);
  }
});

test('?edit=<athleteId> opens the edit form once and clears the param', () => {
  const screen = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(screen, /searchParams\.get\('edit'\)/);
  assert.match(screen, /params\.delete\('edit'\)/);
});

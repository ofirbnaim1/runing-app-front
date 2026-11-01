import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Needs attention: human labels and actions from utils/needsAttention, sorted by urgency on the
// hub and (by default) on the roster.

const read = (path: string) => readFileSync(path, 'utf8');

test('the hub inbox lists every reason by urgency, each with its action and link', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  const inbox = read('src/app/components/coach/CoachTodayInbox.tsx');
  assert.match(hub, /<CoachTodayInbox\s+needsAttention=\{data\.needsAttention\}/);
  // Rows (athlete × reason) are built and sorted by utils/coachInbox, on top of utils/needsAttention.
  assert.match(inbox, /buildInboxRows\(needsAttention \?\? \[\], overrides, now\)/);
  assert.match(inbox, /\{row\.info\.action\}/);
  assert.match(inbox, /to=\{row\.link\.to\}/);
  // The old ad-hoc labels ("% compliance") are gone.
  assert.doesNotMatch(hub, /% compliance|attentionSummary/);
});

test('the roster defaults to needs attention first and keeps the other sort options', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(roster, /useState<RosterSortKey>\(DEFAULT_ROSTER_SORT\)/);
  // C3: one reason chip per row (the most urgent); the chip itself opens the next step (2026-11-01).
  assert.match(readFileSync('src/app/utils/athletesScreen.ts', 'utf8'), /sortReasonsByUrgency\(flags\)/);
  assert.match(readFileSync('src/app/components/coach/AthleteRosterParts.tsx', 'utf8'), /getAttentionLink\(reason, athleteId\)/);
  // Column headers still sort.
  assert.match(roster, /onClick=\{\(\) => changeSort\(key\)\}/);
});

test('scheduled workouts open one athlete as a list from a Resend link', () => {
  const assignments = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(assignments, /athleteId: searchParams\.get\('athleteId'\)\?\.trim\(\) \|\| ''/);
  assert.match(assignments, /resolveInitialView\(searchParams\.get\('view'\), isDesktop\)/);
});

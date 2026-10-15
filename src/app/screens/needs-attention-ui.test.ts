import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Needs attention: human labels and actions from utils/needsAttention, sorted by urgency on the
// hub and (by default) on the roster.

const read = (path: string) => readFileSync(path, 'utf8');

test('the hub sorts needs attention by urgency and shows each reason with an action', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /sortByAttention\(data\?\.needsAttention \?\? \[\], \(item\) => item\.reasons/);
  assert.match(hub, /const \[primary, \.\.\.others\] = sortReasonsByUrgency\(item\.reasons\);/);
  assert.match(hub, /formatAttentionReason\(primary, item\)/);
  assert.match(hub, /\{info\.action\}/);
  assert.match(hub, /const link = getAttentionLink\(primary, item\.athleteId\);/);
  // The old ad-hoc labels ("% compliance") are gone.
  assert.doesNotMatch(hub, /% compliance|attentionSummary/);
});

test('the roster defaults to needs attention first and keeps the other sort options', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(roster, /useState<RosterSortKey>\(DEFAULT_ROSTER_SORT\)/);
  assert.match(roster, /ROSTER_SORT_OPTIONS\.map\(\(option\) =>/);
  assert.match(roster, /sortReasonsByUrgency\(row\.flags\)/);
  assert.match(roster, /getAttentionLink\(getMostUrgentReason\(row\.flags\), row\.athleteId\)/);
  // Column headers still sort.
  assert.match(roster, /onClick=\{\(\) => changeSort\(column\.key\)\}/);
});

test('scheduled workouts open one athlete as a list from a Resend link', () => {
  const assignments = read('src/app/screens/PlanningAssignments.tsx');
  assert.match(assignments, /athleteId: searchParams\.get\('athleteId'\)\?\.trim\(\) \|\| ''/);
  assert.match(assignments, /searchParams\.get\('view'\) === 'list' \? 'list' : 'board'/);
});

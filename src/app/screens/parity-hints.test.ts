import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('hints that were tooltips are now text on the page (a phone has no hover)', () => {
  const today = read('components/home/TodayCard.tsx');
  assert.doesNotMatch(today, /title=\{delivery\.hint/);
  assert.match(today, /data-testid="today-delivery-hint"/);
  assert.doesNotMatch(today, /title=\{chapter\.label\}/);
  // The full-names line under the ruler is gone (2026-11-11): the ruler names its chapters, strides read "Strides".
  assert.doesNotMatch(today, /data-testid="today-step-names-full"/);
  // Home's nearest goal shows only name · letter · days left: no "Important race" line (he said 2026-11-29).
  assert.doesNotMatch(read('components/home/NearestGoalCard.tsx'), /goalPriorityHint|home-nearest-goal-priority-hint/);
  for (const file of ['components/home/NearestGoalCard.tsx', 'components/goals/GoalsTimelineCard.tsx', 'components/goals/GoalsManageSheet.tsx']) {
    assert.doesNotMatch(read(file), /title=\{goalPriorityHint/, file);
  }
  assert.match(read('components/compare/CompareRepLadder.tsx'), /data-testid="compare-rep-legend"/);
  assert.doesNotMatch(read('components/compare/CompareRepLadder.tsx'), /title=\{`\$\{run\.date\}/);
  assert.match(read('components/compare/CompareRepTable.tsx'), /data-testid="compare-rep-table-legend"/);
});

test('the history table groups by month only when sorted by date and the status column is history-free', () => {
  const table = read('components/workouts/WorkoutsTable.tsx');
  assert.match(table, /sort\.key === 'date' && Boolean\(monthHeads\)/);
  assert.match(table, /showStatus = true/);
  const workouts = read('screens/Workouts.tsx');
  assert.match(workouts, /showStatus=\{!embedded\}/);
  assert.match(workouts, /data-testid="workouts-sort"/);
});

test('the Athletes screen has the health declarations tab and the old page redirects there', () => {
  assert.match(read('screens/PlanningAthletes.tsx'), /tab === 'health' \? <PlanningHealthDeclarationsPanel \/>/);
  assert.match(read('screens/PlanningHealthDeclarations.tsx'), /Navigate to=\{`\/planning\/athletes\?\$\{params\.toString\(\)\}`\}/);
});

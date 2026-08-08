import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = readFileSync(new URL('../src/app/screens/PlanningAssignments.tsx', import.meta.url), 'utf8');

test('PlanningAssignments defaults to backend all-visible status filter', () => {
  assert.match(source, /function emptyFilters\(\): FilterState \{\s*return \{\s*status: '',/s);
  assert.match(source, /\{ value: '', label: 'All visible' \}/);
});

test('PlanningAssignments keeps explicit status filters available', () => {
  assert.match(source, /\{ value: 'assigned', label: 'Scheduled' \}/);
  assert.match(source, /\{ value: 'completed', label: 'Completed' \}/);
  assert.match(source, /\{ value: 'cancelled', label: 'Cancelled' \}/);
});

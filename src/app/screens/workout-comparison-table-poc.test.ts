import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const pocSource = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutComparisonTablePoc.tsx'), 'utf8');
const routesSource = readFileSync(resolve(process.cwd(), 'src/app/routes.tsx'), 'utf8');
const productionSource = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8');

test('registers the comparison table POC as a development-only route', () => {
  assert.match(routesSource, /path: "\/dev\/workout-comparison-table-poc"/);
  assert.match(routesSource, /import\.meta\.env\.DEV \? <WorkoutComparisonTablePoc \/>/);
});

test('includes four table alternatives and representative workout samples', () => {
  for (const option of ['Option A', 'Option B', 'Option C', 'Option D']) {
    assert.match(pocSource, new RegExp(option));
  }
  for (const sample of ['Intervals 1500 × 5', 'Fartlek Repeat 6', 'Progressive steady run']) {
    assert.match(pocSource, new RegExp(sample));
  }
  assert.match(pocSource, /<table/g);
  assert.doesNotMatch(pocSource, /\bCard\b/);
});

test('Option B uses accessible expandable lap rows without lap-count copy', () => {
  assert.match(pocSource, /Option B · User preferred direction/);
  assert.match(pocSource, /data-testid={`option-b-expand-\$\{row\.id\}`}/);
  assert.match(pocSource, /aria-expanded=\{isExpanded\}/);
  assert.match(pocSource, /aria-controls={`option-b-laps-\$\{row\.id\}`}/);
  assert.match(pocSource, /setExpandedRowId\(isExpanded \? null : row\.id\)/);
  assert.match(pocSource, /data-testid={`option-b-laps-\$\{row\.id\}`}/);
  assert.match(pocSource, /<td colSpan=\{4\}/);
  assert.doesNotMatch(pocSource, /recorded laps/i);
});

test('Option B preserves repeat hierarchy and lap detail columns', () => {
  assert.match(pocSource, /Repeat \{row\.repeatCount\} times/);
  assert.match(pocSource, /Rep \$\{rep\} · Run/);
  assert.match(pocSource, /Rep \$\{rep\} · Recovery/);
  for (const heading of ['Lap', 'Type', 'Duration', 'Distance', 'Pace', 'HR']) {
    assert.match(pocSource, new RegExp(`>${heading}(?:<|\\s)`));
  }
});

test('keeps the production comparison table implementation intact', () => {
  assert.match(productionSource, /data-testid="workout-comparison-table"/);
  assert.doesNotMatch(productionSource, /WorkoutComparisonTablePoc/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const pocSource = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutComparisonTablePoc.tsx'), 'utf8');
const routesSource = readFileSync(resolve(process.cwd(), 'src/app/routes.tsx'), 'utf8');
const productionSource = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8') + readFileSync(resolve(process.cwd(), 'src/app/components/workouts/PlannedVsActualCard.tsx'), 'utf8');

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

test('Option B simplifies repeated rows without collapsing their data', () => {
  const optionBSource = pocSource.slice(pocSource.indexOf('function TwoLineTable'), pocSource.indexOf('function RepeatBlockTable'));
  assert.doesNotMatch(optionBSource, /Repeat \{row\.repeatCount\} times/);
  assert.doesNotMatch(optionBSource, /row\.step/);
  assert.match(pocSource, /run: 'Run'/);
  assert.match(pocSource, /recovery: 'Recovery'/);
  assert.match(optionBSource, /data-testid={`option-b-step-\$\{row\.id\}`}/);
  assert.match(pocSource, /Array\.from\(\{ length: 5 \}/);
  assert.match(pocSource, /id: `run-\$\{rep\}`/);
  assert.match(pocSource, /id: `recovery-\$\{rep\}`/);
});

test('Option B keeps a minimal accessible chevron and lap detail columns', () => {
  const optionBSource = pocSource.slice(pocSource.indexOf('function TwoLineTable'), pocSource.indexOf('function RepeatBlockTable'));
  assert.match(optionBSource, /focus-visible:ring-2/);
  assert.doesNotMatch(optionBSource, /border border-zinc-700 bg-zinc-900/);
  assert.match(optionBSource, /rotate-180/);
  assert.doesNotMatch(optionBSource, />Type<\/th>/);
  assert.doesNotMatch(optionBSource, /\{lap\.type\}/);
  for (const heading of ['Lap', 'Duration', 'Distance', 'Pace', 'HR']) {
    assert.match(optionBSource, new RegExp(`>${heading}(?:<|\\s)`));
  }
});

test('Option B renders a table summary with workout totals', () => {
  assert.match(pocSource, /data-testid="option-b-summary"/);
  assert.match(pocSource, /summary\.distance/);
  assert.match(pocSource, /summary\.duration/);
  assert.match(pocSource, /summary\.pace/);
  assert.match(pocSource, /summary\.hr/);
});

test('Option B filters types without mutating or reordering source rows', () => {
  const optionBSource = pocSource.slice(pocSource.indexOf('function TwoLineTable'), pocSource.indexOf('function RepeatBlockTable'));
  for (const filter of ['All', 'Warmup', 'Run', 'Recovery', 'Cooldown', 'Extra KM', 'Not planned']) {
    assert.match(pocSource, new RegExp(`'${filter}'`));
  }
  assert.match(optionBSource, /data-testid="option-b-type-filter"/);
  assert.match(optionBSource, /aria-pressed=\{typeFilter === filter\}/);
  assert.match(optionBSource, /rows\.filter\(\(row\) => optionBMatchesFilter\(row, typeFilter\)\)/);
  assert.match(pocSource, /optionBStepLabel\(row\) === filter/);
  assert.match(pocSource, /filter === 'Not planned' && row\.target === 'Not planned'/);
  assert.match(optionBSource, /visibleRows\.map\(\(row\)/);
  assert.match(optionBSource, /expandedRowId === row\.id/);
});

test('keeps the comparison-table POC isolated while production uses the approved V2 layout', () => {
  assert.match(productionSource, /data-testid="workout-comparison-table"/);
  assert.match(productionSource, /data-layout="v2-main-set"/);
  assert.doesNotMatch(productionSource, /WorkoutComparisonTablePoc/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { WorkoutStepGroupDto } from '../api/contracts';
import { buildRepeatContextMap } from '../utils/workoutRepeatContext.ts';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8');

test('comparison table keeps structural target separate from pace', () => {
  assert.match(source, /<th[^>]*>Target<\/th>[\s\S]*?<th[^>]*>Pace<\/th>/);
  assert.match(source, /\{formatStepStructuralTarget\(group\)\}[\s\S]*?\{plannedValue\.label\}/);
  assert.doesNotMatch(source, /formatStepStructuralTarget\(group\)[^}]*plannedValue\.label/);
});

test('comparison table places delta before duration and distance', () => {
  assert.match(source, />Δ<\/th>[\s\S]*?>Duration<\/th>[\s\S]*?>Distance<\/th>/);
  assert.match(source, /differenceSummary\.label[\s\S]*?ACTUAL_STEP_METRICS\.map/);
});

test('comparison table fills the card while retaining a compact mobile scroll width', () => {
  const marker = source.indexOf('data-testid="workout-comparison-table"');
  const table = marker >= 0 ? source.slice(source.lastIndexOf('<table', marker), marker + 40) : '';

  assert.match(table, /data-layout="balanced"/);
  assert.match(table, /\bw-full\b/);
  assert.match(table, /w-\[36rem\]/);
  assert.match(table, /sm:min-w-0/);
});

test('comparison summary retains pace, duration, distance, and heart rate', () => {
  assert.match(source, />Summary<[\s\S]*?>Pace<[\s\S]*?>Duration<[\s\S]*?>Distance<[\s\S]*?>HR</);
});

test('comparison table renders repeat occurrences as normal rows without presentation labels', () => {
  assert.doesNotMatch(source, /data-repeat-header/);
  assert.doesNotMatch(source, /Repeat \{repeatContext\.repeatCount\} times/);
  assert.doesNotMatch(source, /Rep \$\{repeatContext\.iterationIndex\}/);
  assert.doesNotMatch(source, /pagedRepeatContexts/);
  assert.match(source, /isMeaningfulWorkoutStepGroup/);
});

test('target cell contains only the structural planned value', () => {
  const targetValue = '{formatStepStructuralTarget(group)}';
  const valueIndex = source.indexOf(targetValue);
  const cellStart = source.lastIndexOf('<td', valueIndex);
  const cellEnd = source.indexOf('</td>', valueIndex);
  const targetCell = valueIndex >= 0 && cellStart >= 0 && cellEnd >= 0
    ? source.slice(cellStart, cellEnd)
    : '';

  assert.match(targetCell, /formatStepStructuralTarget\(group\)/);
  assert.doesNotMatch(targetCell, /formatStepTypeLabel/);
  assert.doesNotMatch(targetCell, /repeatContext|Rep \$\{/);
});

function repeatRow(stepIndex: number, iterationIndex: number, childIndex: number): WorkoutStepGroupDto {
  return {
    stepIndex,
    displayOrder: stepIndex + 1,
    originalPlannedStepIndex: childIndex + 1,
    isInsideRepeat: true,
    repeatParentStepIndex: 3,
    repeatCount: 5,
    repeatChildIndex: childIndex,
    repeatChildCount: 2,
    repeatIterationIndex: iterationIndex,
    plannedDistanceKm: childIndex === 0 ? 1.5 : 0,
    plannedTimeSeconds: childIndex === 1 ? 90 : 0,
  } as WorkoutStepGroupDto;
}

test('five-repeat response retains every iteration and child in display order', () => {
  const groups = Array.from({ length: 5 }, (_, iteration) => [
    repeatRow((iteration * 2) + 1, iteration + 1, 0),
    repeatRow((iteration * 2) + 2, iteration + 1, 1),
  ]).flat();
  const contexts = buildRepeatContextMap(groups);

  assert.equal(contexts.size, 10);
  assert.deepEqual(groups.map((group) => contexts.get(group.stepIndex)?.iterationIndex), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  assert.deepEqual(groups.map((group) => contexts.get(group.stepIndex)?.childIndex), [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
  assert.equal(groups.filter((group) => group.plannedDistanceKm === 1.5).length, 5);
  assert.equal(groups.some((group) => group.plannedDistanceKm === 7.5), false);
  assert.equal(groups.filter((group) => group.plannedTimeSeconds === 90).length, 5);
  assert.equal(groups.some((group) => group.plannedTimeSeconds === 425), false);
});

test('missing iteration metadata degrades without a fake repeat label', () => {
  const group = repeatRow(1, 1, 0);
  delete group.repeatIterationIndex;

  assert.equal(buildRepeatContextMap([group]).size, 0);
});

test('expanded lap rows use the non-zero actual duration resolver', () => {
  assert.match(source, /formatWorkoutLapDuration\(lap\)/);
  assert.doesNotMatch(source, /lap\.timeSeconds > 0 \? formatDurationHms\(lap\.timeSeconds\) : lap\.time \|\| '-'/);
});

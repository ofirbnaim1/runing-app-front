import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { WorkoutStepGroupDto } from '../api/contracts';
import { buildRepeatContextMap } from '../utils/workoutRepeatContext.ts';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8');

test('comparison table uses one Option B planned versus actual layout', () => {
  assert.equal((source.match(/data-testid="workout-comparison-table"/g) || []).length, 1);
  assert.match(source, /data-layout="option-b"/);
  assert.match(source, />Step<\/th>[\s\S]*?>Target<\/th>[\s\S]*?>Actual<\/th>[\s\S]*?>Δ<\/th>/);
  assert.doesNotMatch(source, /data-layout="balanced"/);
  assert.doesNotMatch(source, />Actual pace<\/th>/);
});

test('comparison table keeps structural target separate from planned pace', () => {
  assert.match(source, /\{formatStepStructuralTarget\(group\)\}[\s\S]*?\{plannedValue\.label\}/);
  assert.doesNotMatch(source, /formatStepStructuralTarget\(group\)[^}]*plannedValue\.label/);
});

test('comparison rows keep actual distance, duration, pace, HR, then delta', () => {
  assert.match(source, /formatWorkoutStepActualMetric\(group, 'distance'\)[\s\S]*?formatWorkoutStepActualMetric\(group, 'time'\)/);
  assert.match(source, /Actual pace · \{actualValue\} · HR \{formatWorkoutStepActualMetric\(group, 'hr'\)\}[\s\S]*?differenceSummary\.label/);
});

test('comparison table fills the card without the old dense minimum width', () => {
  const marker = source.indexOf('data-testid="workout-comparison-table"');
  const table = marker >= 0 ? source.slice(source.lastIndexOf('<table', marker), marker + 40) : '';

  assert.match(table, /data-layout="option-b"/);
  assert.match(table, /\bw-full\b/);
  assert.doesNotMatch(table, /min-w-\[36rem\]/);
});

test('comparison summary retains pace, duration, distance, and heart rate', () => {
  assert.match(source, />Summary<[\s\S]*?summaryMetrics\.distanceLabel[\s\S]*?summaryMetrics\.timeLabel[\s\S]*?summaryMetrics\.avgPaceLabel[\s\S]*?summaryMetrics\.avgHrLabel/);
  assert.match(source, /selectedStepFilter === 'All' \? 'Workout totals'/);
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

test('Option B step labels are type-only while repeat rows stay separate', () => {
  assert.match(source, /data-testid={`workout-step-label-\$\{group\.stepIndex\}`}>\{formatStepTypeLabel\(group\)\}/);
  assert.doesNotMatch(source, /Rep \$\{/);
  assert.doesNotMatch(source, /Repeat \{.*repeatCount.*\} times/);
  assert.doesNotMatch(source, /7\.50 km|7:05/);
});

test('Option B chevrons are accessible, subtle, and only appear for rows with laps', () => {
  assert.match(source, /function hasExpandableActualLaps[\s\S]*?actualLaps\.length > 0/);
  assert.match(source, /data-testid={`workout-step-expand-\$\{group\.stepIndex\}`}/);
  assert.match(source, /aria-expanded=\{isExpanded\}/);
  assert.match(source, /aria-controls={`workout-step-laps-\$\{group\.stepIndex\}`}/);
  assert.match(source, /focus-visible:ring-2/);
  assert.match(source, /rotate-180/);
  assert.doesNotMatch(source, /h-5 w-5 items-center justify-center rounded-md border/);
});

test('expanded row-specific lap table has five columns and no Type column', () => {
  const start = source.indexOf('aria-label={`Laps for ${formatStepTypeLabel(group)}');
  const end = source.indexOf('</table>', start);
  const lapTable = start >= 0 && end >= 0 ? source.slice(start, end) : '';
  assert.match(lapTable, />Lap<\/th>[\s\S]*?>Duration<\/th>[\s\S]*?>Distance<\/th>[\s\S]*?>Pace<\/th>[\s\S]*?>HR<\/th>/);
  assert.doesNotMatch(lapTable, />Type<\/th>/);
  assert.match(lapTable, /group\.actualLaps\.map/);
  assert.match(source, /data-testid={`workout-step-laps-\$\{group\.stepIndex\}`}/);
  assert.match(source, /<td colSpan=\{4\}/);
});

test('type filters preserve source order and hide nonmatching rows', () => {
  assert.match(source, /data-testid="workout-step-type-filter"/);
  for (const filter of ['All', 'Warmup', 'Run', 'Recovery', 'Cooldown', 'Extra KM', 'Not planned']) {
    assert.match(source, new RegExp(`['\"]${filter}['\"]`));
  }
  assert.match(source, /groups\.filter\(\(group\) => isMeaningfulWorkoutStepGroup\(group\) && formatStepTypeLabel\(group\) === selectedStepFilter\)/);
  assert.match(source, /pagedStructureRows = useMemo[\s\S]*?filteredStepGroups\.slice/);
  assert.match(source, /setExpandedStepIndexes\(\[\]\)/);
});

test('Extra KM remains not planned and uses real unassigned lap summary data', () => {
  assert.match(source, />Extra KM<\/span>/);
  assert.match(source, />Not planned<\/span>/);
  assert.match(source, /extraSummaryMetrics\.distanceLabel/);
  assert.match(source, /extraSummaryMetrics\.timeLabel/);
  assert.match(source, /visibleUnassignedLapRows\.map/);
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

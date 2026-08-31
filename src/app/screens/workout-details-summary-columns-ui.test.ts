import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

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

test('comparison table renders explicit repeat context without empty control rows', () => {
  assert.match(source, /buildRepeatContextMap/);
  assert.match(source, /Repeat \{repeatContext\.repeatCount\} times/);
  assert.match(source, /isMeaningfulWorkoutStepGroup/);
});

test('expanded lap rows use the non-zero actual duration resolver', () => {
  assert.match(source, /formatWorkoutLapDuration\(lap\)/);
  assert.doesNotMatch(source, /lap\.timeSeconds > 0 \? formatDurationHms\(lap\.timeSeconds\) : lap\.time \|\| '-'/);
});

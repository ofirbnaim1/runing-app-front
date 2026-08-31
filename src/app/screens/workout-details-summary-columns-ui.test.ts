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

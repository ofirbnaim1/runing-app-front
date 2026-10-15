import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutComparison.tsx'), 'utf8');

test('athlete workout comparison uses the imported shared metric configuration everywhere', () => {
  assert.match(source, /import\s*\{[\s\S]*WORKOUT_COMPARISON_METRICS[\s\S]*\}\s*from '\.\.\/utils\/workoutStepMetrics'/);
  assert.match(source, /WORKOUT_COMPARISON_METRICS\.map/);
  assert.match(source, /rowSpan=\{WORKOUT_COMPARISON_METRICS\.length\}/);
  assert.doesNotMatch(source, /\bCOMPARISON_METRICS\b/);
});

test('athlete workout comparison normalizes optional series before rendering rows', () => {
  assert.match(source, /comparison\.lapSeries \?\? \[\]/);
  assert.match(source, /comparison\.stepSeries \?\? \[\]/);
  assert.match(source, /comparison\.splitSeries \?\? \[\]/);
});

test('comparison insights are shown as plain text, never as raw server HTML', () => {
  assert.match(source, /import \{ toPlainText \} from '\.\.\/utils\/plainText'/);
  assert.match(source, /\.map\(\(insight\) => toPlainText\(insight\.text\)\)/);
  assert.doesNotMatch(source, /\{insight\.text\}/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/);
});

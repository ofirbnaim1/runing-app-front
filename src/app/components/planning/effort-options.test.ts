import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { COACH_EFFORT_OPTIONS, normalizeCoachEffortLevel } from './effort-options.ts';

test('coach effort options are exactly Easy, Medium, and Fast', () => {
  assert.deepEqual(COACH_EFFORT_OPTIONS, [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'fast', label: 'Fast' },
  ]);
});

test('Hard cannot be normalized as a selectable coach effort', () => {
  assert.equal(normalizeCoachEffortLevel('Easy'), 'easy');
  assert.equal(normalizeCoachEffortLevel('Med'), 'medium');
  assert.equal(normalizeCoachEffortLevel('Medium'), 'medium');
  assert.equal(normalizeCoachEffortLevel('Fast'), 'fast');
  assert.equal(normalizeCoachEffortLevel('Hard'), null);
});

test('coach step editor renders effort choices only from the shared option list', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/components/planning/BasicWorkoutStepEditor.tsx'), 'utf8');

  assert.match(source, /COACH_EFFORT_OPTIONS\.map/);
  assert.doesNotMatch(source, /<option[^>]+value=["']hard["']/i);
});

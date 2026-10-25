import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { paceAthletesFrom } from './builder-pace-preview.ts';
import { resolveTargetPace } from '../coach-board/athlete-estimate.ts';

const anchors = { easy: 330, marathon: 270, half: 260, threshold: 250, tenK: 240, fiveK: 235, interval: 225, repetition: 210 };

test('the builder previews paces only for active athletes with Daniels paces, by name', () => {
  const athletes = [
    { athleteId: 'b', firstName: 'Noa', status: 'active', paceAnchors: anchors },
    { athleteId: 'a', firstName: 'Dana', status: 'active', paceAnchors: anchors, thresholdPaceSeconds: 250 },
    { athleteId: 'c', firstName: 'Old', status: 'archived', paceAnchors: anchors },
    { athleteId: 'd', firstName: 'New', status: 'active', paceAnchors: null },
  ] as never[];
  const choices = paceAthletesFrom(athletes, (athlete: { firstName: string }) => athlete.firstName);
  assert.deepEqual(choices.map((choice) => choice.id), ['a', 'b']);
  assert.equal(resolveTargetPace('vdot_marathon@90%', choices[0].context), 300);
});

test('the target editor offers % of the anchor speed and shows the resolved pace', () => {
  const editor = readFileSync(new URL('./BasicWorkoutStepEditor.tsx', import.meta.url), 'utf8');
  assert.match(editor, /VDOT_PERCENT_CHOICES\.map/);
  assert.match(editor, /data-testid="vdot-resolved-pace"/);
});

test('an old structure opens read-only: the builder never renders the step editor, only the steps to read', () => {
  const dialog = readFileSync(new URL('./WorkoutBuilderDialog.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(dialog, /<BasicWorkoutStepEditor/);
  assert.match(dialog, /<OldStepsReadOnly steps=\{value\.steps\} \/>/);
  assert.match(dialog, /data-testid="builder-rebuild"/);
});

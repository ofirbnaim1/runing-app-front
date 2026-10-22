import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { formatVdotTargetLabel, formatVdotTargetValue, isVdotTarget, parseVdotTarget, VDOT_TARGET_OPTIONS } from './vdot-targets.ts';
import { formatCoachTargetDisplay } from './workout-step-utils.ts';

test('VDOT targets use distinct persisted identifiers and keep legacy Easy separate', () => {
  assert.deepEqual(VDOT_TARGET_OPTIONS.map((option) => option.value), [
    'vdot_easy', 'vdot_marathon', 'vdot_half', 'vdot_threshold', 'vdot_10k', 'vdot_5k', 'vdot_interval', 'vdot_repetition',
  ]);
  assert.equal(isVdotTarget('easy'), false);
  assert.equal(isVdotTarget('vdot_easy'), true);
  assert.equal(formatVdotTargetLabel('vdot_threshold'), 'Threshold');
  assert.equal(formatVdotTargetLabel('vdot_10k'), '10K pace');
  assert.equal(isVdotTarget('vdot_10k'), true);
  assert.equal(isVdotTarget(' VDOT_10K '), true);
  assert.equal(formatCoachTargetDisplay('vdot_repetition'), 'VDOT Repetition');
});

test('new target choices omit pace intensity while retaining its legacy edit path', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/components/planning/BasicWorkoutStepEditor.tsx'), 'utf8');
  assert.match(source, /target\.mode === 'pace_intensity_percent'/);
  assert.match(source, /t\('Pace intensity % \(legacy\)'\)/);
  assert.doesNotMatch(source, /<option value="pace_intensity_percent">Pace intensity %<\/option>/);
  assert.match(source, /optgroup label=\{t\('VDOT training pace'\)\}/);
});

test('coach athlete editor provides all four race-result dates', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/components/profile/AthleteProfileEditorSections.tsx'), 'utf8');
  for (const label of ['5K result date', '10K result date', 'Half Marathon result date', 'Marathon result date']) {
    assert.equal(source.includes(label), true, `${label} should be present`);
  }
});

test('a Daniels anchor takes an offset in seconds per km, positive = slower', () => {
  assert.deepEqual(parseVdotTarget('vdot_marathon+10s'), { target: 'vdot_marathon', offsetSeconds: 10 });
  assert.deepEqual(parseVdotTarget(' VDOT_10K - 15s '), { target: 'vdot_10k', offsetSeconds: -15 });
  assert.deepEqual(parseVdotTarget('vdot_half'), { target: 'vdot_half', offsetSeconds: 0 });
  assert.equal(parseVdotTarget('vdot_marathon+61s'), null);
  assert.equal(parseVdotTarget('vdot_mile+5s'), null);
  assert.equal(parseVdotTarget('pace +10s'), null);
  assert.equal(isVdotTarget('vdot_marathon+10s'), false);
  assert.equal(formatVdotTargetValue('vdot_marathon', 10), 'vdot_marathon+10s');
  assert.equal(formatVdotTargetValue('vdot_10k', -20), 'vdot_10k-20s');
  assert.equal(formatVdotTargetValue('vdot_10k', 0), 'vdot_10k');
  assert.equal(formatVdotTargetLabel('vdot_marathon+10s'), 'Marathon ⁦+10s⁩');
  assert.equal(formatCoachTargetDisplay('vdot_5k-5s'), 'VDOT 5K pace ⁦−5s⁩');
});

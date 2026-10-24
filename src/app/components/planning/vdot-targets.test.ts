import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { applyVdotAdjustment, formatVdotTargetLabel, formatVdotTargetValue, isVdotTarget, parseVdotTarget, VDOT_TARGET_OPTIONS, vdotIntensityPercent } from './vdot-targets.ts';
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
  assert.deepEqual(parseVdotTarget('vdot_marathon+10s'), { target: 'vdot_marathon', offsetSeconds: 10, percent: 100 });
  assert.deepEqual(parseVdotTarget(' VDOT_10K - 15s '), { target: 'vdot_10k', offsetSeconds: -15, percent: 100 });
  assert.deepEqual(parseVdotTarget('vdot_half'), { target: 'vdot_half', offsetSeconds: 0, percent: 100 });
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

test('a Daniels anchor takes a share of its speed in an advanced choice: 95% is slower, 105% faster', () => {
  assert.deepEqual(parseVdotTarget('vdot_marathon@95%'), { target: 'vdot_marathon', offsetSeconds: 0, percent: 95 });
  assert.deepEqual(parseVdotTarget('vdot_threshold @ 105 %'), { target: 'vdot_threshold', offsetSeconds: 0, percent: 105 });
  assert.equal(parseVdotTarget('vdot_marathon@65%'), null);
  assert.equal(parseVdotTarget('vdot_marathon@125%'), null);
  assert.equal(formatVdotTargetValue('vdot_marathon', 10, 95), 'vdot_marathon@95%');
  assert.equal(formatVdotTargetValue('vdot_marathon', 0, 100), 'vdot_marathon');
  assert.equal(formatVdotTargetLabel('vdot_marathon@95%'), 'Marathon ⁦95%⁩');
  // Like the server: round(anchor × 100 / percent); an offset adds seconds.
  assert.equal(applyVdotAdjustment(300, { offsetSeconds: 0, percent: 95 }), 316);
  assert.equal(applyVdotAdjustment(300, { offsetSeconds: 0, percent: 105 }), 286);
  assert.equal(applyVdotAdjustment(300, { offsetSeconds: 10, percent: 100 }), 310);
  assert.equal(applyVdotAdjustment(null, { offsetSeconds: 10, percent: 100 }), null);
});

test('intensity as a percentage of VDOT: the anchor share, scaled by its adjustment', () => {
  assert.equal(vdotIntensityPercent({ target: 'vdot_threshold', offsetSeconds: 0, percent: 100 }), 88);
  assert.equal(vdotIntensityPercent({ target: 'vdot_marathon', offsetSeconds: 0, percent: 95 }), 76);
  assert.equal(vdotIntensityPercent({ target: 'vdot_marathon', offsetSeconds: 10, percent: 100 }), 77);
  assert.equal(vdotIntensityPercent({ target: 'vdot_10k', offsetSeconds: -10, percent: 100 }), 96);
});

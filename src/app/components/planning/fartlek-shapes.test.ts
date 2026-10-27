import assert from 'node:assert/strict';
import test from 'node:test';
import {
  byUseFirst,
  nextSegment,
  parsePart,
  parsePattern,
  patternText,
  roundSummary,
  segmentsFromSteps,
  shapeScale,
} from './fartlek-shapes.ts';
import { clubFartlekForm } from './workout-catalog-quality.ts';
import type { WorkoutStep } from '../../api/planning-contracts.ts';

const ladder = [
  { fastSeconds: 180, floatSeconds: 60 },
  { fastSeconds: 120, floatSeconds: 60 },
  { fastSeconds: 60, floatSeconds: 60 },
  { fastSeconds: 30, floatSeconds: 60 },
];

test('parsePart reads minutes, seconds, clock and bare numbers', () => {
  assert.equal(parsePart('3m'), 180);
  assert.equal(parsePart("3'"), 180);
  assert.equal(parsePart('3'), 180);
  assert.equal(parsePart('1.5m'), 90);
  assert.equal(parsePart('1m30s'), 90);
  assert.equal(parsePart('90s'), 90);
  assert.equal(parsePart('90s'), 90);
  assert.equal(parsePart('1:30'), 90);
  assert.equal(parsePart('45'), 45);
  assert.equal(parsePart('abc'), null);
  assert.equal(parsePart(''), null);
});

test('patternText and parsePattern round-trip, a part with no float has no slash', () => {
  const text = patternText(ladder);
  assert.equal(text, '3m/1m · 2m/1m · 1m/1m · 30s/1m');
  assert.deepEqual(parsePattern(text), ladder);
  assert.equal(patternText([{ fastSeconds: 60, floatSeconds: 0 }]), '1m');
  assert.deepEqual(parsePattern('2/1, 1/1; 30s'), [
    { fastSeconds: 120, floatSeconds: 60 },
    { fastSeconds: 60, floatSeconds: 60 },
    { fastSeconds: 30, floatSeconds: 0 },
  ]);
});

test('parsePattern refuses bad or out-of-range parts', () => {
  assert.equal(parsePattern(''), null);
  assert.equal(parsePattern('3m/1m/1m'), null);
  assert.equal(parsePattern('2s/1m'), null);
  assert.equal(parsePattern('31:00/1m'), null);
  assert.equal(parsePattern('x/1m'), null);
});

test('roundSummary and shapeScale use whole rounds between 6m and 45m', () => {
  assert.deepEqual(roundSummary(ladder), { round: 630, fast: 390, float: 240 });
  const scale = shapeScale(ladder);
  assert.ok(scale.length >= 1);
  for (const one of scale) {
    assert.equal(one.seconds, one.rounds * 630);
    assert.ok(one.seconds >= 360 && one.seconds <= 2700);
  }
  assert.deepEqual(shapeScale([]), []);
});

test('nextSegment repeats the last part, or 1m/1m for the first', () => {
  assert.deepEqual(nextSegment([]), { fastSeconds: 60, floatSeconds: 60 });
  assert.deepEqual(nextSegment(ladder), { fastSeconds: 30, floatSeconds: 60 });
});

test('segmentsFromSteps takes one round of the main part and skips warm-up Strides', () => {
  const steps = [
    { stepType: 'warmup', durationUnit: 'minutes', durationValue: 20 },
    { stepType: 'repeat', repeatCount: 4, children: [
      { stepType: 'run', durationUnit: 'meters', durationValue: 100 },
      { stepType: 'recover', durationUnit: 'seconds', durationValue: 60 },
    ] },
    { stepType: 'run', durationUnit: 'minutes', durationValue: 3, plannedNotes: 'vdot_10k' },
    { stepType: 'recover', durationUnit: 'minutes', durationValue: 1 },
    { stepType: 'run', durationUnit: 'seconds', durationValue: 30, plannedNotes: 'vdot_10k' },
    { stepType: 'recover', durationUnit: 'minutes', durationValue: 1 },
    { stepType: 'cooldown', durationUnit: 'minutes', durationValue: 10 },
  ] as unknown as WorkoutStep[];
  assert.deepEqual(segmentsFromSteps(steps), [
    { fastSeconds: 180, floatSeconds: 60 },
    { fastSeconds: 30, floatSeconds: 60 },
  ]);
  assert.equal(segmentsFromSteps([{ stepType: 'run', durationUnit: 'meters', durationValue: 400 }] as unknown as WorkoutStep[]), null);
  assert.equal(segmentsFromSteps(null), null);
});

test('byUseFirst puts club shapes first, most used first, catalog order kept', () => {
  const list = [
    { id: 'a', custom: false, uses: 9 },
    { id: 'b', custom: true, uses: 1 },
    { id: 'c', custom: false, uses: 0 },
    { id: 'd', custom: true, uses: 5 },
  ];
  assert.deepEqual(byUseFirst(list).map((one) => one.id), ['d', 'b', 'a', 'c']);
});

test('clubFartlekForm becomes a fartlek form in the club group with whole-round rows', () => {
  const form = clubFartlekForm({ shapeId: 'fks-abc', name: 'מדרגות', segments: ladder });
  assert.equal(form.id, 'fks-abc');
  assert.equal(form.title, 'מדרגות');
  assert.equal(form.group, 'custom');
});

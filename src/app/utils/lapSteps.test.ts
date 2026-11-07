import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutLapDto } from '../api/contracts';
import { setLang } from '../i18n/i18n.ts';
import { lapsByStep, stepGrades } from './lapSteps.ts';

setLang('he');

let index = 0;
const lap = (workoutStepIndex: number | null, intensity: string, distanceKm: number, timeSeconds: number, avgHr = 150): WorkoutLapDto => ({
  lapIndex: index++, distanceKm, time: '', timeSeconds, avgHr, avgPace: '4:00', workoutStepIndex, lapTrigger: 'Distance', intensity,
});
const times = (count: number, make: () => WorkoutLapDto) => Array.from({ length: count }, make);

test('a progression long run from the watch reads as its steps, not 30 km laps', () => {
  const laps = [
    ...times(4, () => lap(0, 'Warmup', 1, 300)), lap(0, 'Warmup', 0.15, 39),
    ...times(8, () => lap(1, 'Active', 1, 230)),
    ...times(8, () => lap(2, 'Active', 1, 218)),
    ...times(5, () => lap(3, 'Active', 1, 215)), lap(3, 'Active', 0.07, 24),
    ...times(2, () => lap(4, 'Cooldown', 1, 320)), lap(4, 'Cooldown', 0.54, 184),
  ];
  const steps = lapsByStep(laps);
  assert.deepEqual(steps?.map((step) => [step.label, step.distanceKm]), [['חימום', 4.15], ['ריצה 1', 8], ['ריצה 2', 8], ['ריצה 3', 5.07], ['שחרור', 2.54]]);
  assert.equal(steps?.[1].timeSeconds, 1840);
  assert.equal(steps?.[1].avgPace, '', 'the pace comes from the step, not its first lap');
});

test('a repeat keeps every pass, and a recovery stays apart from the work', () => {
  const steps = lapsByStep([
    lap(1, 'Active', 1, 199), lap(2, 'Recovery', 0.25, 105),
    lap(3, 'Active', 1, 197), lap(3, 'Active', 1, 202), lap(4, 'Recovery', 0.23, 105),
    lap(1, 'Active', 1, 197), lap(2, 'Recovery', 0.26, 105),
  ]);
  assert.deepEqual(steps?.map((step) => [step.label, step.distanceKm]), [['ריצה 1', 1], ['התאוששות', 0.25], ['ריצה 2', 2], ['התאוששות', 0.23], ['ריצה 3', 1], ['התאוששות', 0.26]]);
});

test('one work step keeps a plain name', () => {
  assert.deepEqual(lapsByStep([lap(0, 'Warmup', 2, 600), lap(1, 'Active', 5, 1200), lap(2, 'Cooldown', 1, 300)])?.map((step) => step.label), ['חימום', 'ריצה', 'שחרור']);
});

test('a free run has no steps, whatever its laps', () => {
  assert.equal(lapsByStep(times(10, () => lap(0, 'Interval', 1, 300))), null);
  assert.equal(lapsByStep([lap(0, 'Active', 3.2, 900), lap(0, 'Active', 0.4, 80)]), null, 'manual laps stay laps');
  assert.equal(lapsByStep([lap(null, 'Active', 1, 300), lap(null, 'Recovery', 1, 300)]), null);
  assert.equal(lapsByStep([]), null);
});

test('heart rate is weighted by time and skips laps without one', () => {
  const steps = lapsByStep([lap(0, 'Warmup', 1, 300, 120), lap(1, 'Active', 1, 300, 150), lap(1, 'Active', 0.1, 100, 170), lap(1, 'Active', 0.1, 100, 0)]);
  assert.equal(steps?.[1].avgHr, 155);
});

test('a step grade is its laps weighted by distance', () => {
  const first = lap(0, 'Warmup', 3, 900);
  const second = lap(0, 'Warmup', 1, 300);
  const third = lap(1, 'Active', 1, 240);
  const steps = lapsByStep([first, second, third])!;
  const grades = stepGrades(steps, new Map([[first.lapIndex, 1], [second.lapIndex, 5], [third.lapIndex, null]]));
  assert.equal(grades.get(first.lapIndex), 2);
  assert.equal(grades.get(third.lapIndex), null);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { lapSeconds } from './lapTime.ts';
import { formatDuration } from './formatters.ts';
import { lapsByStep } from './lapSteps.ts';
import type { WorkoutLapDto } from '../api/contracts.ts';

// 2026-11-11, Hananel's 200 m reps: Garmin Connect shows 0:39.7 and 3:18/km for a 39.685 s lap; whole seconds gave 3:20.

test('a lap uses its exact time, and whole seconds when it has none', () => {
  assert.equal(lapSeconds({ timeSeconds: 40, exactTimeSeconds: 39.685 }), 39.685);
  assert.equal(lapSeconds({ timeSeconds: 40, exactTimeSeconds: null }), 40);
  assert.equal(lapSeconds({ timeSeconds: 40 }), 40);
  assert.equal(lapSeconds({ timeSeconds: 40, exactTimeSeconds: 0 }), 40);
});

// 2026-11-23, owner: segment times read "0:45.0" on the run page; the athlete does not need tenths.
test('a lap time shows whole seconds, never tenths', () => {
  const shown = (timeSeconds: number, exactTimeSeconds?: number) => formatDuration(lapSeconds({ timeSeconds, exactTimeSeconds }));
  assert.equal(shown(45, 45.02), '0:45');
  assert.equal(shown(40, 39.685), '0:40');
  assert.equal(shown(68, 67.848), '1:08');
  assert.equal(shown(338, 338.064), '5:38');
  assert.equal(shown(40), '0:40');
});

const lap = (lapIndex: number, step: number, exact: number): WorkoutLapDto => ({
  lapIndex, distanceKm: 0.2, time: '', timeSeconds: Math.round(exact), exactTimeSeconds: exact, avgHr: 150, avgPace: '',
  workoutStepIndex: step, lapTrigger: 'Distance', intensity: 'active',
});

test('a step of laps adds up the exact times', () => {
  const steps = lapsByStep([lap(0, 0, 39.685), lap(1, 1, 67.848), lap(2, 0, 40.881), lap(3, 0, 39.433)]);
  assert.ok(steps);
  assert.equal(steps[2].timeSeconds, 80);
  assert.ok(Math.abs((steps[2].exactTimeSeconds ?? 0) - 80.314) < 1e-9);
});

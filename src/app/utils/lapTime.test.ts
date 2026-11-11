import assert from 'node:assert/strict';
import test from 'node:test';
import { formatLapTenths, lapSeconds } from './lapTime.ts';
import { lapsByStep } from './lapSteps.ts';
import type { WorkoutLapDto } from '../api/contracts.ts';

// 2026-11-11, Hananel's 200 m reps: Garmin Connect shows 0:39.7 and 3:18/km for a 39.685 s lap; whole seconds gave 3:20.

test('a lap uses its exact time, and whole seconds when it has none', () => {
  assert.equal(lapSeconds({ timeSeconds: 40, exactTimeSeconds: 39.685 }), 39.685);
  assert.equal(lapSeconds({ timeSeconds: 40, exactTimeSeconds: null }), 40);
  assert.equal(lapSeconds({ timeSeconds: 40 }), 40);
  assert.equal(lapSeconds({ timeSeconds: 40, exactTimeSeconds: 0 }), 40);
});

test('a short lap shows tenths like Garmin Connect, a long one stays m:ss', () => {
  assert.equal(formatLapTenths({ timeSeconds: 40, exactTimeSeconds: 39.685 }), '0:39.7');
  assert.equal(formatLapTenths({ timeSeconds: 20, exactTimeSeconds: 20.233 }), '0:20.2');
  assert.equal(formatLapTenths({ timeSeconds: 60, exactTimeSeconds: 59.97 }), '1:00.0');
  assert.equal(formatLapTenths({ timeSeconds: 68, exactTimeSeconds: 67.848 }), '1:07.8');
  assert.equal(formatLapTenths({ timeSeconds: 338, exactTimeSeconds: 338.064 }), null);
  assert.equal(formatLapTenths({ timeSeconds: 40 }), null);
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

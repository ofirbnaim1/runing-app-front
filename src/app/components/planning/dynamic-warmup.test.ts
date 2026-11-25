import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import { heDictionary } from '../../i18n/he/index.ts';
import { buildStepChapters } from './scheduled-step-rows.ts';
import { DRILLS, DYN_BASE, drillsOf, placeDynamicWarmup } from './dynamic-warmup.ts';

const step = (stepType: string, value: number, unit: string, extra: object = {}) => ({
  stepKey: `${stepType}-${value}`, stepType, advancementType: 'automatic', durationKind: unit === 'seconds' || unit === 'minutes' ? 'time' : 'distance',
  durationValue: value, durationUnit: unit, plannedNotes: '', targetKind: 'free_text', effortLabel: '', repeatCount: null, children: [], ...extra,
}) as unknown as ResolvedWorkoutStep;
const set = (repeatCount: number, children: ResolvedWorkoutStep[], key: string) => ({ ...step('repeat', 0, 'seconds'), stepKey: key, repeatCount, children }) as ResolvedWorkoutStep;
const warm = step('warmup', 1200, 'seconds');
const cool = step('cooldown', 600, 'seconds');
const strides = set(4, [step('run', 100, 'meters', { plannedNotes: 'strides' }), step('recover', 60, 'seconds')], 'strides');
const interval = set(8, [step('run', 120, 'seconds', { resolvedPaceSecondsPerKm: 230 }), step('recover', 120, 'seconds')], 'main');
const quality = [warm, strides, interval, cool];

const place = (steps: ResolvedWorkoutStep[], workoutType: string, extra: object = {}) =>
  placeDynamicWarmup({ status: 'assigned', workoutType, code: '', garminActivityId: '', resolvedSteps: steps, executionStatus: 'planned', ...extra } as never, buildStepChapters(steps));
/** The title of the chapter the drills stand before. */
const beforeOf = (steps: ResolvedWorkoutStep[], index: number) => buildStepChapters(steps)[index];

test('the whole list stands after the warm-up: before Strides, or before the main part without them', () => {
  const placed = place(quality, 'intervals');
  assert.equal(placed?.kind, 'full');
  assert.ok(beforeOf(quality, placed!.beforeChapter).strides);

  const bare = [warm, interval, cool];
  const plain = place(bare, 'intervals');
  assert.equal(plain?.kind, 'full');
  assert.equal(beforeOf(bare, plain!.beforeChapter).main, true);
});

test('easy, long and recovery runs, and a key workout with no warm-up, get the short list at the start', () => {
  const easy = [step('run', 2700, 'seconds')];
  assert.deepEqual(place(easy, 'easy'), { kind: 'short', beforeChapter: 0 });
  assert.deepEqual(place(quality, 'long'), { kind: 'short', beforeChapter: 0 });
  assert.deepEqual(place(easy, '', { code: 'RECV·30m' }), { kind: 'short', beforeChapter: 0 });
  assert.deepEqual(place([interval], 'intervals'), { kind: 'short', beforeChapter: 0 });
});

test('a race gets the whole list after its warm-up; a race without one, or from 25 km up, gets none', () => {
  const race = (km: number) => [warm, step('run', km, 'km'), cool];
  assert.equal(place(race(10), 'race')?.kind, 'full');
  assert.equal(place(race(21.1), 'race')?.kind, 'full');
  assert.equal(place(race(42.2), 'race'), null);
  assert.equal(place([step('run', 10, 'km')], 'race'), null);
  assert.equal(place([warm, strides], 'other', { code: 'WU 20m' })?.kind, 'full');
});

test('a workout that was run, linked, missed or cancelled shows no drills', () => {
  assert.equal(place(quality, 'intervals', { executionStatus: 'completed' }), null);
  assert.equal(place(quality, 'intervals', { executionStatus: 'missed' }), null);
  assert.equal(place(quality, 'intervals', { status: 'cancelled' }), null);
  assert.equal(place(quality, 'intervals', { garminActivityId: '123' }), null);
  assert.equal(place([], 'intervals'), null);
});

test('ten drills in full, four in short, every one with Hebrew text and its picture and clip', () => {
  assert.equal(DRILLS.length, 10);
  assert.deepEqual(drillsOf('short').map((drill) => drill.id), ['hip', 'ankle', 'swing', 'knees']);
  for (const drill of DRILLS) {
    for (const text of [drill.name, drill.part, drill.dose, drill.cue]) assert.ok(heDictionary[text], text);
    for (const ext of ['png', 'webp']) assert.ok(existsSync(new URL(`../../../../public/${DYN_BASE}${drill.id}.${ext}`, import.meta.url)), `${drill.id}.${ext}`);
  }
  assert.ok(existsSync(new URL(`../../../../public/${DYN_BASE}kit.js`, import.meta.url)));
});

test('the drills never change the steps: same chapters with and without them', () => {
  const before = JSON.stringify(quality);
  place(quality, 'intervals');
  assert.equal(JSON.stringify(quality), before);
});

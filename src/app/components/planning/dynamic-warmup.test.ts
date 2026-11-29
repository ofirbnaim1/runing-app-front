import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import { heDictionary } from '../../i18n/he/index.ts';
import { buildStepChapters } from './scheduled-step-rows.ts';
import { DRILLS, DYN_BASE, dynamicWarmupAfter } from './dynamic-warmup.ts';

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

/** The chapter the drills stand after; null when there are none. */
const place = (steps: ResolvedWorkoutStep[]) => dynamicWarmupAfter(steps, buildStepChapters(steps));
const easyRun = step('run', 2700, 'seconds');

test('every workout with a warm-up block has the drills after it, and after its Strides, before the main part', () => {
  assert.ok(buildStepChapters(quality)[1].strides);
  assert.equal(place(quality), 1, '2026-11-29: חימום → Strides → חימום דינמי → main part');
  assert.ok(!buildStepChapters(quality)[2].strides);
  assert.equal(place([warm, interval, cool]), 0);
  assert.equal(place([warm, easyRun, cool]), 0, 'easy or long run');
  assert.equal(place([warm, step('run', 42.2, 'km')]), 0, 'race of any length');
  assert.equal(place([warm]), 0, 'a warm-up alone');
});

test('the warm-up is found where it stands: after another step, in two blocks, before a progression', () => {
  assert.equal(place([easyRun, warm, interval]), 1);
  assert.equal(place([warm, step('warmup', 300, 'seconds'), interval]), 1);
  const progression = [warm, ...[300, 280, 260].map((pace, i) => step('run', 600 + i, 'seconds', { resolvedPaceSecondsPerKm: pace })), cool];
  assert.equal(place(progression), 0);
});

test('a workout without a warm-up block has none', () => {
  assert.equal(place([easyRun]), null);
  assert.equal(place([interval, cool]), null);
  assert.equal(place([]), null);
});

test('ten drills, every one with Hebrew text and its picture and clip', () => {
  assert.equal(DRILLS.length, 12);
  for (const drill of DRILLS) {
    for (const text of [drill.name, drill.part, drill.dose, drill.cue]) assert.ok(heDictionary[text], text);
    for (const ext of ['png', 'webp']) assert.ok(existsSync(new URL(`../../../../public/${DYN_BASE}${drill.id}.${ext}`, import.meta.url)), `${drill.id}.${ext}`);
  }
  assert.ok(existsSync(new URL(`../../../../public/${DYN_BASE}kit.js`, import.meta.url)));
});

test('the drills never change the steps: same chapters with and without them', () => {
  const before = JSON.stringify(quality);
  place(quality);
  assert.equal(JSON.stringify(quality), before);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthletePaceAnchors, WorkoutStep } from '../../api/planning-contracts.ts';
import { focusPartRows, resolveFocus, summarizeForFocus, weekEffect } from './library-focus.ts';
import {
  draggedWidth, isWideLibrary, LIBRARY_MAX_WIDTH, LIBRARY_NORMAL_WIDTH, LIBRARY_WIDE_WIDTH, readLibraryLayout, resizeLibrary, toggleWide, writeLibraryLayout,
} from './library-layout.ts';

test('dragging the edge resizes, collapses when too narrow and turns wide past the details width', () => {
  assert.deepEqual(resizeLibrary(150), { open: false, width: LIBRARY_NORMAL_WIDTH });
  assert.deepEqual(resizeLibrary(250), { open: true, width: 280 });
  assert.deepEqual(resizeLibrary(2000), { open: true, width: LIBRARY_MAX_WIDTH });
  assert.equal(isWideLibrary(resizeLibrary(600)), true);
  assert.equal(isWideLibrary(resizeLibrary(400)), false);
  // RTL: the Library is on the left and its right edge faces the board.
  assert.equal(draggedWidth(320, 500, 560, true), 380);
  assert.equal(draggedWidth(320, 500, 560, false), 260);
  assert.equal(toggleWide({ open: true, width: 320 }).width, LIBRARY_WIDE_WIDTH);
  assert.equal(toggleWide({ open: true, width: 640 }).width, LIBRARY_NORMAL_WIDTH);
});

test('the layout is remembered and a bad value falls back to the default', () => {
  const values = new Map<string, string>();
  const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  assert.deepEqual(readLibraryLayout(false, store), { open: false, width: LIBRARY_NORMAL_WIDTH });
  writeLibraryLayout({ open: true, width: 610 }, store);
  assert.deepEqual(readLibraryLayout(false, store), { open: true, width: 610 });
  values.set('rc.board.library.layout.v1', '{oops');
  assert.deepEqual(readLibraryLayout(true, store), { open: true, width: LIBRARY_NORMAL_WIDTH });
});

const anchors = (threshold: number): AthletePaceAnchors => ({
  vdot: 50, isProvisional: false, easy: threshold + 80, easyFast: threshold + 50, marathon: threshold + 13, half: threshold + 16,
  tenK: threshold + 4, fiveK: threshold - 4, threshold, interval: threshold - 20, repetition: threshold - 36,
});
const step = (overrides: Partial<WorkoutStep>): WorkoutStep => ({
  stepKey: Math.random().toString(36), stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1,
  durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...overrides,
});

test('athletes in focus: distance and main-part pace ranges, and a row per part with a cell per athlete', () => {
  const steps = [
    step({ stepType: 'warmup', durationKind: 'time', durationValue: 10, durationUnit: 'minutes', plannedNotes: 'vdot_easy' }),
    step({ durationValue: 5, plannedNotes: 'vdot_threshold' }),
    step({ stepType: 'cooldown', durationValue: 1, plannedNotes: 'vdot_easy' }),
  ];
  const athletes = [
    { athleteId: 'a', name: 'A', pace: { anchors: anchors(240) } },
    { athleteId: 'b', name: 'B', pace: { anchors: anchors(270) } },
    { athleteId: 'c', name: 'C', pace: { anchors: null } },
  ];
  const summary = summarizeForFocus(steps, athletes);
  assert.deepEqual(summary.mainPace, { low: 240, high: 270 });
  // C has no paces: the time warm-up has no distance, so only A and B make the distance range.
  assert.equal(summary.meters?.low, 6000 + Math.round(600 / 350 * 1000));
  const rows = focusPartRows(summary);
  assert.deepEqual(rows.map((row) => row.part), ['warmup', 'main', 'cooldown', 'total']);
  assert.equal(rows[1].cells[0].meters, 5000);
  assert.equal(rows[3].cells[2].meters, null);
  assert.deepEqual(resolveFocus(['c', 'a', 'gone'], athletes).map((athlete) => athlete.athleteId), ['a', 'c']);
});

test('the week effect of a dragged workout', () => {
  const week = { targetKm: 50, plannedQualityKm: 20, plannedAutofillKm: 15.5, unplannedKm: 4 };
  assert.deepEqual(weekEffect(week, 12400), { beforeKm: 39.5, afterKm: 51.9, targetKm: 50 });
  assert.equal(weekEffect(undefined, 12400), null);
  assert.equal(weekEffect(week, null), null);
});

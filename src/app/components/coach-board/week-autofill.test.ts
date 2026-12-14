import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import {
  EMPTY_LOCKS,
  addDays,
  applySuggestionEdit,
  computeWeekAutofill,
  dayIndex,
  describeRunCode,
  describeRunName,
  extendedRunName,
  extensionContentPayload,
  longRunCapKm,
  moveSuggestionDay,
  parsePaceInput,
  removeSuggestionDay,
  removableAutofillIds,
  liveRemovableIds,
  resolveEasyTarget,
  splitByWeight,
  toApplyRun,
  type AutofillAssignment,
  type AutofillResult,
  longRunAllowed,
} from './week-autofill.ts';

setLang('he');

const WEEK = '2026-10-18'; // a Sunday
const day = (index: number) => addDays(WEEK, index);

const athlete = (extra: Partial<WeekAutofillAthleteContext> = {}): WeekAutofillAthleteContext => ({
  athleteId: 'a1',
  targetKm: 100,
  targetIsCarried: false,
  previousWeekTargetKm: 95,
  previousWeekCompletedKm: 90,
  completedKm: 0,
  unplannedRuns: [],
  restDays: [],
  restDaysThisWeek: null,
  longRunDay: 6,
  easyTarget: { mode: 'pace', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 },
  blockedDates: [],
  ...extra,
});

let counter = 0;
const quality = (index: number, km: number, extra: Partial<AutofillAssignment> = {}): AutofillAssignment => {
  counter += 1;
  return {
    assignedWorkoutId: `q${counter}`,
    athleteId: 'a1',
    scheduledDate: day(index),
    status: 'assigned',
    estimatedDistanceMeters: km * 1000,
    workoutType: 'intervals',
    ...extra,
  };
};

type RunInput = {
  athlete?: Partial<WeekAutofillAthleteContext>;
  assignments?: AutofillAssignment[];
  today?: string;
  locks?: Parameters<typeof computeWeekAutofill>[0]['locks'];
  removableIds?: string[];
};

const run = (input: RunInput): AutofillResult =>
  computeWeekAutofill({
    athlete: athlete(input.athlete),
    assignments: input.assignments ?? [],
    weekStart: WEEK,
    today: input.today ?? WEEK,
    locks: input.locks,
    removableIds: input.removableIds,
  });

const total = (result: AutofillResult) => result.suggestions.reduce((sum, item) => sum + item.km, 0);
const byDate = (result: AutofillResult, date: string) => result.suggestions.filter((item) => item.date === date);

test('Dani: target 100 with 10 km quality Sun/Tue/Thu and no rest day sums exactly to 100 with a long run and doubles', () => {
  const assignments = [quality(0, 10), quality(2, 10), quality(4, 10)];
  const result = run({ assignments });
  assert.equal(result.status, 'ok');
  assert.equal(result.plannedQualityKm, 30);
  assert.equal(total(result) + 30, 100);
  assert.equal(result.suggestedKm, 70);
  const long = result.suggestions.filter((item) => item.kind === 'long');
  assert.equal(long.length, 1);
  assert.equal(long[0].date, day(6));
  assert.equal(long[0].km, 26);
  const doubles = [...new Set(result.suggestions.map((item) => item.date))].filter((date) => byDate(result, date).length > 1);
  assert.ok(doubles.length >= 1, 'a double is present');
  const qualityDays = new Set([day(0), day(2), day(4)]);
  for (const date of doubles) assert.ok(!qualityDays.has(addDays(date, 1)), `no double on ${date}`);
  for (const item of result.suggestions) assert.ok(!qualityDays.has(item.date));
  for (const item of result.suggestions) assert.ok(Number.isInteger(item.km) && item.km >= 5, `${item.id} ${item.km}`);
  const evening = result.suggestions.find((item) => item.slot === 'evening');
  assert.ok(evening && evening.km >= 6 && evening.km <= 8);
});

test('Michal: target 60, quality Mon 10 / Wed 8, Friday rest -> exactly 60, no doubles, long on Saturday', () => {
  const assignments = [quality(1, 10), quality(3, 8)];
  const result = run({ athlete: { targetKm: 60, restDays: [5] }, assignments });
  assert.equal(total(result) + 18, 60);
  assert.equal(result.suggestions.every((item) => item.slot === 'single'), true);
  const long = result.suggestions.find((item) => item.kind === 'long');
  assert.equal(long?.date, day(6));
  assert.equal(long?.km, 16);
  assert.deepEqual(result.suggestions.map((item) => dayIndex(item.date)), [0, 2, 4, 6]);
  assert.equal(byDate(result, day(5)).length, 0);
  for (const item of result.suggestions.filter((entry) => entry.kind === 'easy')) assert.ok(item.km <= 12);
});

test('R1: a gap of zero or less suggests nothing', () => {
  const full = run({ athlete: { targetKm: 20 }, assignments: [quality(1, 20)] });
  assert.equal(full.suggestions.length, 0);
  assert.equal(full.status, 'no_gap');
  const over = run({ athlete: { targetKm: 20 }, assignments: [quality(1, 30)] });
  assert.equal(over.suggestions.length, 0);
});

test('R1: unplanned runs count and cancelled assignments do not', () => {
  const cancelled = quality(1, 40, { status: 'cancelled' });
  const result = run({ athlete: { targetKm: 60, unplannedRuns: [{ date: day(0), distanceKm: 10 }] }, assignments: [cancelled] });
  assert.equal(total(result), 50);
});

test('board line: quality runs counted, done = completed or partial, autofill and cancelled runs left out', () => {
  const result = run({
    assignments: [
      quality(0, 10, { executionStatus: 'completed' }),
      quality(2, 8, { executionStatus: 'partial' }),
      quality(4, 12),
      quality(1, 6, { origin: 'week_autofill', executionStatus: 'completed' }),
      quality(3, 9, { status: 'cancelled' }),
      // The coach's own easy run and the long run are not quality sessions (the long run has its own place).
      quality(5, 8, { workoutType: 'easy', executionStatus: 'completed' }),
      quality(6, 20, { workoutType: 'long' }),
      quality(6, 7, { workoutType: 'other', code: 'EASY-7K' }),
    ],
  });
  assert.equal(result.qualityCount, 3);
  assert.equal(result.qualityDoneCount, 2);
});

test('no target means nothing is suggested', () => {
  const result = run({ athlete: { targetKm: null } });
  assert.equal(result.status, 'no_target');
  assert.deepEqual(result.suggestions, []);
});

test('R2: past days never get runs', () => {
  const result = run({ athlete: { targetKm: 60 }, today: day(3) });
  assert.ok(result.suggestions.length > 0);
  for (const item of result.suggestions) assert.ok(item.date >= day(3));
  assert.equal(total(result), 60);
});

test('R2: blocked dates and rest days (also the per-week override) are skipped', () => {
  const blocked = run({ athlete: { targetKm: 60, blockedDates: [{ date: day(2), reason: 'race' }, { date: day(6), reason: 'unavailable' }] } });
  assert.ok(!blocked.suggestions.some((item) => item.date === day(2) || item.date === day(6)));
  assert.equal(total(blocked), 60);
  assert.equal(blocked.suggestions.find((item) => item.kind === 'long')?.date, day(5));
  const override = run({ athlete: { targetKm: 60, restDays: [1], restDaysThisWeek: [3] } });
  assert.ok(override.suggestions.some((item) => item.date === day(1)));
  assert.ok(!override.suggestions.some((item) => item.date === day(3)));
});

test('R3: an existing long run is not duplicated; a Friday long-run day is honoured', () => {
  const withLong = run({ athlete: { targetKm: 60 }, assignments: [quality(6, 20, { workoutType: 'long' })] });
  assert.equal(withLong.suggestions.filter((item) => item.kind === 'long').length, 0);
  assert.equal(total(withLong), 40);
  const byCode = run({ athlete: { targetKm: 60 }, assignments: [quality(5, 20, { workoutType: 'easy', code: 'LNG · 20K' })] });
  assert.equal(byCode.suggestions.filter((item) => item.kind === 'long').length, 0);
  const friday = run({ athlete: { targetKm: 60, longRunDay: 5 } });
  assert.equal(friday.suggestions.find((item) => item.kind === 'long')?.date, day(5));
});

test('R3: the long run is 26% of the target and capped by 165 minutes at the easy pace', () => {
  assert.equal(longRunCapKm(335), 29);
  assert.equal(longRunCapKm(null), 32);
  assert.equal(longRunCapKm(240), 32);
  assert.equal(longRunCapKm(420), 23);
  const slow = run({ athlete: { targetKm: 100, easyTarget: { mode: 'pace', easySlowPaceSeconds: 420, vdot: 30, hrLow: 150, hrHigh: 155, maxHr: 190 } } });
  assert.equal(slow.suggestions.find((item) => item.kind === 'long')?.km, 23);
  assert.equal(total(slow), 100);
});

test('R4: the day after a quality day gets a lighter run', () => {
  const result = run({ athlete: { targetKm: 60 }, assignments: [quality(0, 10)] });
  const monday = byDate(result, day(1))[0];
  const wednesday = byDate(result, day(3))[0];
  assert.ok(monday.km < wednesday.km, `${monday.km} < ${wednesday.km}`);
});

test('R6: no run under 5 km; the lightest day is dropped and the rest redistributed', () => {
  const result = run({ athlete: { targetKm: 30 }, today: day(2) });
  for (const item of result.suggestions) assert.ok(item.km >= 5, `${item.id} ${item.km}`);
  assert.equal(total(result), 30);
});

test('R6: a regular easy run stays within 20% of the target', () => {
  const result = run({ athlete: { targetKm: 60 } });
  for (const item of result.suggestions.filter((entry) => entry.kind === 'easy')) assert.ok(item.km <= 12, `${item.km}`);
});

test('R7: no doubles below a 100 km target', () => {
  const result = run({ athlete: { targetKm: 80 }, assignments: [quality(1, 10)] });
  assert.ok(result.suggestions.every((item) => item.slot === 'single'));
});

test('R7: a double never lands on the day before a quality day', () => {
  const result = run({ athlete: { targetKm: 120 }, assignments: [quality(2, 10), quality(4, 10)] });
  const dates = [...new Set(result.suggestions.map((item) => item.date))];
  for (const date of dates.filter((entry) => byDate(result, entry).length > 1)) {
    assert.notEqual(date, day(1));
    assert.notEqual(date, day(3));
  }
  assert.equal(total(result) + 20, 120);
});

test('R7: when singles run out of room, a short evening run goes on a quality day', () => {
  const result = run({
    athlete: { targetKm: 100, restDays: [1, 2, 3, 4, 5] },
    assignments: [quality(0, 12), quality(6, 12)],
  });
  const evenings = result.suggestions.filter((item) => item.slot === 'evening');
  assert.ok(evenings.length >= 1);
  for (const item of evenings) assert.ok(item.km >= 6 && item.km <= 8);
});

test('R8: pace, heart rate and missing-pace targets', () => {
  assert.deepEqual(resolveEasyTarget(athlete()).target, { mode: 'pace', paceSeconds: 335 });
  assert.deepEqual(resolveEasyTarget(athlete({ easyTarget: { mode: 'hr', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 } })).target, { mode: 'hr', hrLow: 150, hrHigh: 155 });
  const noPaceWithHr = resolveEasyTarget(athlete({ easyTarget: { mode: 'pace', easySlowPaceSeconds: null, vdot: null, hrLow: 150, hrHigh: 155, maxHr: 190 } }));
  assert.deepEqual(noPaceWithHr.target, { mode: 'hr', hrLow: 150, hrHigh: 155 });
  const nothing = resolveEasyTarget(athlete({ easyTarget: { mode: 'pace', easySlowPaceSeconds: null, vdot: null, hrLow: 150, hrHigh: 155, maxHr: null } }));
  assert.deepEqual(nothing.target, { mode: 'none' });
  assert.equal(nothing.missingPace, true);
});

test('autofill runs default to no target, with no missing-pace warning', () => {
  const none = resolveEasyTarget(athlete({ easyTarget: { mode: 'none', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 } }));
  assert.deepEqual(none, { target: { mode: 'none' }, missingPace: false });
  const result = run({ athlete: { targetKm: 60, easyTarget: { mode: 'none', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 } } });
  assert.ok(result.suggestions.length > 0);
  assert.ok(result.suggestions.every((item) => item.target.mode === 'none'));
  assert.ok(!result.warnings.some((item) => item.code === 'missing_pace'));
});

test('R9: a missing pace warns but still suggests', () => {
  const result = run({ athlete: { targetKm: 60, easyTarget: { mode: 'pace', easySlowPaceSeconds: null, vdot: null, hrLow: 150, hrHigh: 155, maxHr: null } } });
  assert.ok(result.suggestions.length > 0);
  assert.ok(result.suggestions.every((item) => item.target.mode === 'none'));
  assert.ok(result.warnings.some((item) => item.code === 'missing_pace'));
});

test('R9: quality above 30% and a target jump above 110% warn', () => {
  const heavy = run({ athlete: { targetKm: 50 }, assignments: [quality(1, 20)] });
  assert.ok(heavy.warnings.some((item) => item.code === 'quality_over_30'));
  const jump = run({ athlete: { targetKm: 100, previousWeekTargetKm: 80 } });
  assert.ok(jump.warnings.some((item) => item.code === 'target_jump'));
  const calm = run({ athlete: { targetKm: 100, previousWeekTargetKm: 95 }, assignments: [quality(1, 10)] });
  assert.equal(calm.warnings.length, 0);
});

test('R9: no free day at all warns it cannot place', () => {
  const result = run({ athlete: { targetKm: 60, restDays: [0, 1, 2, 3, 4, 5, 6] } });
  assert.equal(result.suggestions.length, 0);
  assert.equal(result.status, 'no_room');
  assert.ok(result.warnings.some((item) => item.code === 'cannot_place'));
});

test('R10: a locked suggestion is kept and the rest rebalance around it', () => {
  const first = run({ athlete: { targetKm: 60 } });
  const locks = applySuggestionEdit(EMPTY_LOCKS, {
    fromDate: day(0), toDate: day(0), kind: 'easy', split: 'single', km: 12, eveningKm: 0, target: { mode: 'pace', paceSeconds: 330 },
  });
  const after = run({ athlete: { targetKm: 60 }, locks });
  const locked = byDate(after, day(0));
  assert.equal(locked.length, 1);
  assert.equal(locked[0].km, 12);
  assert.equal(locked[0].locked, true);
  assert.deepEqual(locked[0].target, { mode: 'pace', paceSeconds: 330 });
  assert.equal(total(after), 60);
  assert.notEqual(first.suggestions.find((item) => item.date === day(0))?.km, 12);
});

test('R10: a split edit gives a locked morning and evening pair; a stale lock on a taken day is dropped', () => {
  const locks = applySuggestionEdit(EMPTY_LOCKS, {
    fromDate: day(1), toDate: day(1), kind: 'easy', split: 'double', km: 8, eveningKm: 6, target: { mode: 'hr', hrLow: 150, hrHigh: 155 },
  });
  const result = run({ athlete: { targetKm: 60 }, locks });
  assert.deepEqual(byDate(result, day(1)).map((item) => [item.slot, item.km, item.locked]), [['morning', 8, true], ['evening', 6, true]]);
  const taken = run({ athlete: { targetKm: 60 }, locks, assignments: [quality(1, 10)] });
  assert.ok(!taken.suggestions.some((item) => item.locked));
});

test('only the easy run changed now stays: easy runs changed before rebalance again to meet the target', () => {
  const target = { mode: 'pace', paceSeconds: 330 } as const;
  const edit = (locks: typeof EMPTY_LOCKS, index: number, km: number) => applySuggestionEdit(locks, {
    fromDate: day(index), toDate: day(index), kind: 'easy', split: 'single', km, eveningKm: 0, target,
  });
  const first = run({ athlete: { targetKm: 60 } });
  const easyDays = first.suggestions.filter((item) => item.kind === 'easy').map((item) => item.date);
  assert.ok(easyDays.length >= 3);
  // Every easy run edited one after another: the week still adds up, and only the last edit is locked.
  let locks = EMPTY_LOCKS;
  easyDays.forEach((date) => { locks = edit(locks, dayIndex(date), 7); });
  const after = run({ athlete: { targetKm: 60 }, locks });
  assert.equal(total(after), 60);
  const lockedEasy = after.suggestions.filter((item) => item.kind === 'easy' && item.locked);
  assert.deepEqual(lockedEasy.map((item) => [item.date, item.km]), [[easyDays[easyDays.length - 1], 7]]);
  // A drag after an edit: the dragged day stays, the edited one goes back to the pool.
  const shown = run({ athlete: { targetKm: 60 }, locks: edit(EMPTY_LOCKS, dayIndex(easyDays[0]), 7) }).suggestions;
  const free = [0, 1, 2, 3, 4, 5, 6].map(day).find((date) => !shown.some((item) => item.date === date));
  if (free) {
    const moved = moveSuggestionDay(edit(EMPTY_LOCKS, dayIndex(easyDays[0]), 7), shown, easyDays[1], free);
    assert.ok(!moved.runs.some((item) => item.date === easyDays[0]));
  }
});

test('deleting a day keeps it empty; moving a day locks it on the new day', () => {
  const first = run({ athlete: { targetKm: 60 } });
  const removed = run({ athlete: { targetKm: 60 }, locks: removeSuggestionDay(EMPTY_LOCKS, day(0)) });
  assert.equal(byDate(removed, day(0)).length, 0);
  assert.equal(total(removed), 60);
  const moved = moveSuggestionDay(EMPTY_LOCKS, first.suggestions, day(0), day(1));
  const afterMove = run({ athlete: { targetKm: 60 }, locks: moved });
  assert.equal(byDate(afterMove, day(1)).every((item) => item.locked), true);
  assert.equal(byDate(afterMove, day(0)).length, 0);
  assert.equal(total(afterMove), 60);
});

test('a ghost dropped on a day with another suggestion is added beside it, or merged when dropped right on it (2026-12-05)', () => {
  const first = run({ athlete: { targetKm: 60 } });
  const [a, b] = first.suggestions.filter((item) => item.kind === 'easy');
  // Added: the two runs of the day become morning and evening, nothing is refused and the week stays at its target.
  const added = run({ athlete: { targetKm: 60 }, locks: moveSuggestionDay(EMPTY_LOCKS, first.suggestions, a.date, b.date) });
  assert.deepEqual(byDate(added, b.date).map((item) => [item.slot, item.km]), [['morning', b.km], ['evening', a.km]]);
  assert.equal(byDate(added, a.date).length, 0);
  assert.equal(total(added), 60);
  // Merged: one run on that day, the km added up.
  const merged = run({ athlete: { targetKm: 60 }, locks: moveSuggestionDay(EMPTY_LOCKS, first.suggestions, a.date, b.date, b.id) });
  assert.deepEqual(byDate(merged, b.date).map((item) => [item.slot, item.km, item.locked]), [['single', a.km + b.km, true]]);
  assert.equal(byDate(merged, a.date).length, 0);
});

test('a ghost dropped on a day that holds a scheduled workout stays there and is approved beside it (2026-12-05)', () => {
  const assignments = [quality(2, 10)];
  const first = run({ athlete: { targetKm: 60 }, assignments });
  const from = first.suggestions.find((item) => item.kind === 'easy')!;
  const locks = moveSuggestionDay(EMPTY_LOCKS, first.suggestions, from.date, day(2));
  const after = run({ athlete: { targetKm: 60 }, assignments, locks });
  const dropped = byDate(after, day(2));
  assert.deepEqual(dropped.map((item) => [item.km, item.pinned]), [[from.km, true]]);
  assert.equal(toApplyRun(dropped[0]).addToDay, true);
  assert.equal(toApplyRun(first.suggestions[0]).addToDay, undefined);
});

test('after approval: unbalanced only with replaceable autofill runs, and rebalance frees their days', () => {
  const approved = (index: number, km: number, delivery = 'not_sent'): AutofillAssignment =>
    quality(index, km, { origin: 'week_autofill', deliveryStatus: delivery, workoutType: 'easy' });
  const runs = [approved(2, 10), approved(3, 10)];
  const under = run({ athlete: { targetKm: 60 }, assignments: runs });
  assert.equal(under.unbalanced, true);
  assert.equal(under.removableIds.length, 2);
  const rebalanced = run({ athlete: { targetKm: 60 }, assignments: runs, removableIds: under.removableIds });
  assert.equal(total(rebalanced), 60);
  const balanced = run({ athlete: { targetKm: 20 }, assignments: runs });
  assert.equal(balanced.unbalanced, false);
  const sent = run({ athlete: { targetKm: 60 }, assignments: [approved(2, 10, 'sent')] });
  assert.equal(sent.unbalanced, false);
  assert.deepEqual(removableAutofillIds([approved(0, 5)], day(2), WEEK), []);
});

test('2026-12-12: approving after a rebalance never sends a run that was cancelled or completed since the toggle', () => {
  const approved = (index: number): AutofillAssignment =>
    quality(index, 10, { origin: 'week_autofill', deliveryStatus: 'not_sent', workoutType: 'easy' });
  const before = [approved(2), approved(3), approved(4)];
  const chosen = removableAutofillIds(before, day(0), WEEK);
  assert.equal(chosen.length, 3);
  const now = [{ ...before[0], status: 'cancelled' }, { ...before[1], status: 'completed' }, before[2]];
  assert.deepEqual(liveRemovableIds(chosen, now, day(0), WEEK), [before[2].assignedWorkoutId]);
  assert.equal(liveRemovableIds(undefined, now, day(0), WEEK), undefined);
});

test('a gap under 5 km lengthens one approved run: unsent first, sent ones too (updated on the watch)', () => {
  const approved = (index: number, km: number, delivery = 'not_sent'): AutofillAssignment =>
    quality(index, km, { origin: 'week_autofill', deliveryStatus: delivery, workoutType: 'easy' });
  const mixed = run({ athlete: { targetKm: 60 }, assignments: [quality(1, 41), approved(2, 8, 'sent'), approved(4, 7)] });
  assert.equal(mixed.suggestions.length, 0);
  assert.equal(mixed.unbalanced, false);
  assert.equal(mixed.extension?.date, day(4));
  assert.equal(mixed.extension?.fromKm, 7);
  assert.equal(mixed.extension?.toKm, 11);
  assert.equal(mixed.extension?.sent, false);

  const sentOnly = run({ athlete: { targetKm: 60 }, assignments: [quality(1, 48), approved(2, 8, 'sent')] });
  assert.equal(sentOnly.extension?.toKm, 12);
  assert.equal(sentOnly.extension?.sent, true);

  // Over the 20% cap for an easy run: the long run takes it while it stays under its own cap.
  const longOnly = run({ athlete: { targetKm: 60 }, assignments: [quality(1, 32), quality(6, 25, { origin: 'week_autofill', deliveryStatus: 'sent', workoutType: 'long' })] });
  assert.equal(longOnly.extension?.kind, 'long');
  assert.equal(longOnly.extension?.toKm, 28);

  // Past, completed, or no gap: nothing to lengthen.
  assert.equal(run({ athlete: { targetKm: 60 }, assignments: [quality(1, 48), approved(2, 8, 'sent')], today: day(3) }).extension, null);
  assert.equal(run({ athlete: { targetKm: 60 }, assignments: [quality(1, 48), approved(2, 8, 'completed')] }).extension, null);
  assert.equal(run({ athlete: { targetKm: 56 }, assignments: [quality(1, 48), approved(2, 8)] }).extension, null);
});

test('extension payload: the distance step, name and code get the new km', () => {
  assert.equal(extendedRunName('ריצה קלה 8 ק"מ · בוקר', 8, 12), 'ריצה קלה 12 ק"מ · בוקר');
  assert.equal(extendedRunName('ריצה ארוכה 18 ק"מ', 8, 12), 'ריצה ארוכה 18 ק"מ');
  assert.equal(extendedRunName('Recovery', 8, 12), 'Recovery');
  const step = { stepKey: 'step-1', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 8, durationUnit: 'km', plannedNotes: '5:35', repeatCount: null, children: [] };
  const payload = extensionContentPayload(
    { name: 'EASY·8K', code: 'EASY·8K', steps: [step] },
    { assignmentId: 'x', date: day(2), kind: 'easy', fromKm: 8, toKm: 12, sent: true },
  );
  assert.equal(payload.name, 'EASY·12K');
  assert.equal(payload.code, 'EASY·12K');
  assert.equal(payload.steps[0].durationValue, 12);
  assert.equal(payload.steps[0].plannedNotes, '5:35');
});

test('splitByWeight sums exactly', () => {
  assert.deepEqual(splitByWeight(44, [0.7, 0.7, 0.7]), [15, 15, 14]);
  assert.equal(splitByWeight(26, [1, 0.7, 0.7]).reduce((a, b) => a + b, 0), 26);
  assert.deepEqual(splitByWeight(0, [1, 1]), [0, 0]);
});

test('apply run: names, LTR codes, rounded km', () => {
  const result = run({ athlete: { targetKm: 100 }, assignments: [quality(0, 10), quality(2, 10), quality(4, 10)] });
  const long = toApplyRun(result.suggestions.find((item) => item.kind === 'long')!);
  // 2026-12-02: the name is the library code, English only, one tag ("EASY·12K"), not "ריצה קלה 12 ק"מ" + "EAS · 12K".
  assert.equal(long.name, 'LONG·26K');
  assert.equal(long.code, 'LONG·26K');
  assert.equal(long.distanceKm, 26);
  assert.equal(describeRunName('easy', 'morning', 8), 'EASY·8K');
  assert.equal(describeRunName('easy', 'evening', 6), 'EASY·6K');
  assert.equal(describeRunName('easy', 'single', 10), 'EASY·10K');
  assert.equal(describeRunName('long', 'single', 26), 'LONG·26K');
  assert.equal(describeRunCode('easy', 8), 'EASY·8K');
  for (const item of result.suggestions) {
    const applied = toApplyRun(item);
    assert.doesNotMatch(applied.name, /[֐-׿]/);
    assert.equal(applied.name, applied.code);
  }
});

test('a long run written with the library code LONG counts as the long run', () => {
  const byCode = run({ athlete: { targetKm: 60 }, assignments: [quality(5, 20, { workoutType: 'easy', code: 'LONG·20K' })] });
  assert.equal(byCode.suggestions.some((item) => item.kind === 'long'), false);
});

test('pace text parses to seconds', () => {
  assert.equal(parsePaceInput('5:35'), 335);
  assert.equal(parsePaceInput(' 4:50 '), 290);
  assert.equal(parsePaceInput('5:75'), null);
  assert.equal(parsePaceInput('abc'), null);
});

test('a rejected day: its km move to the other free days and the week still reaches the target', () => {
  const assignments = [quality(1, 10), quality(3, 8)];
  const base = computeWeekAutofill({ athlete: athlete({ targetKm: 60, restDays: [5] }), assignments, weekStart: WEEK, today: WEEK });
  const rejected = computeWeekAutofill({ athlete: athlete({ targetKm: 60, restDays: [5] }), assignments, weekStart: WEEK, today: WEEK, rejectedDates: [day(2)] });
  assert.equal(byDate(base, day(2)).length, 1);
  assert.equal(byDate(rejected, day(2)).length, 0);
  assert.equal(total(rejected), total(base));
  assert.deepEqual(rejected.warnings, []);
});

test('a rejected run comes back when the other days cannot take its km (the target is never given up)', () => {
  // Sun-Thu quality or rest, the long run on Sat: the only easy day is Fri. Rejecting it leaves nowhere else to run.
  const assignments = [quality(0, 10), quality(2, 10), quality(4, 10)];
  const athleteIn = athlete({ targetKm: 60, restDays: [1, 3] });
  const base = computeWeekAutofill({ athlete: athleteIn, assignments, weekStart: WEEK, today: WEEK });
  const friday = byDate(base, day(5));
  assert.equal(friday.length, 1);
  const rejected = computeWeekAutofill({ athlete: athleteIn, assignments, weekStart: WEEK, today: WEEK, rejectedDates: [day(5)] });
  assert.equal(byDate(rejected, day(5)).length, 1);
  assert.equal(total(rejected), total(base));
  // Every free day rejected: the runs come back on their days, exactly as before.
  const all = computeWeekAutofill({ athlete: athleteIn, assignments, weekStart: WEEK, today: WEEK, rejectedDates: [5, 6].map(day) });
  assert.deepEqual(all.suggestions.map((item) => [item.date, item.km]), base.suggestions.map((item) => [item.date, item.km]));
});

const raceBlock = (index: number, extra: Record<string, unknown> = {}) => ({
  date: day(index), reason: 'race', eventId: 'r1', title: 'מרוץ', distanceKm: 10, goalTime: '45:00', ...extra,
});

test('a long run keeps away from a race: never the 3 days before it or the day after', () => {
  const races = new Set([day(6)]);
  assert.equal(longRunAllowed(day(5), races), false);
  assert.equal(longRunAllowed(day(3), races), false);
  assert.equal(longRunAllowed(day(2), races), true);
  assert.equal(longRunAllowed(addDays(day(6), 1), races), false);
  assert.equal(longRunAllowed(addDays(day(6), 2), races), true);
  const longOf = (extra: Partial<WeekAutofillAthleteContext>) => run({ athlete: { targetKm: 60, restDays: [], ...extra } }).suggestions.find((item) => item.kind === 'long');
  assert.equal(longOf({ blockedDates: [raceBlock(6)] }), undefined); // Saturday race: Friday is the day before
  assert.equal(longOf({ blockedDates: [raceBlock(5)] }), undefined); // Friday race: Saturday is the day after
  assert.equal(longOf({ blockedDates: [raceBlock(1)] })?.date, day(6)); // far enough from a Monday race
});

test('a race just after the week moves the long run off the days before it', () => {
  const longOf = (raceDatesAhead: string[]) => run({
    athlete: { targetKm: 60, restDays: [], history: { recentWeeksKm: [], lastLongKm: null, recentQuality: [], painDates: [], nextRace: null, raceDatesAhead } },
  }).suggestions.find((item) => item.kind === 'long');
  assert.equal(longOf([addDays(day(6), 1)]), undefined); // Sunday race: both Friday and Saturday are too close
  assert.equal(longOf([addDays(day(6), 3)])?.date, day(5)); // Tuesday race: Saturday is too close, Friday is not
});

test('the runs next to a race are the short ones of the week', () => {
  const result = run({ athlete: { targetKm: 60, restDays: [], blockedDates: [raceBlock(6)] } });
  const dayBefore = result.suggestions.find((item) => item.date === day(5));
  const others = result.suggestions.filter((item) => item.date !== day(5));
  assert.ok(others.length > 0);
  if (dayBefore) others.forEach((item) => assert.ok(dayBefore.km < item.km, `${dayBefore.km} ${item.km}`));
});

test('race day: the race and its warm-up count toward the weekly target, and nothing else is suggested that day', () => {
  const result = run({ athlete: { targetKm: 60, blockedDates: [raceBlock(5)] }, assignments: [quality(1, 10)] });
  assert.equal(result.racePlans.length, 1);
  assert.equal(result.raceKm, 13.6);
  assert.equal(byDate(result, day(5)).length, 0);
  assert.ok(Math.abs(total(result) + 10 + 13.6 - 60) <= 1, `${total(result)}`);
});

test('race day: a race without a goal still counts its distance; a rejected day counts the race only', () => {
  const noGoal = run({ athlete: { targetKm: 60, blockedDates: [raceBlock(5, { goalTime: null })] } });
  assert.equal(noGoal.racePlans[0].status, 'missing_goal');
  assert.equal(noGoal.raceKm, 10.2);
  const rejected = computeWeekAutofill({
    athlete: athlete({ targetKm: 60, blockedDates: [raceBlock(5)] }), assignments: [], weekStart: WEEK, today: WEEK, rejectedDates: [day(5)],
  });
  assert.equal(rejected.racePlans.length, 0);
  assert.equal(rejected.raceKm, 10.2);
});

test('race day: an approved race on the board counts as planned, not again as a race plan', () => {
  const approved = quality(5, 10.2, { workoutType: 'race', code: 'RACE · 10K · 45:00' });
  const result = run({ athlete: { targetKm: 60, blockedDates: [raceBlock(5)] }, assignments: [approved] });
  assert.equal(result.racePlans.length, 0);
  assert.equal(result.raceKm, 0);
  assert.notEqual(result.extension?.assignmentId, approved.assignedWorkoutId);
});

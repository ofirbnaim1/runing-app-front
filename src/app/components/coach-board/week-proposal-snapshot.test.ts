import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AutofillAssignment, AutofillSuggestion } from './week-autofill.ts';
import { forgetSent, snapshotKey, snapshotPicks, takeUnsent, weekHasKeySession, withoutWeekKeySessions } from './week-proposal-snapshot.ts';

// The coach, 2026-11-28: every key session he schedules, from any screen, is measured against the proposal as the
// system made it, so the saved proposal leaves his own sessions out.
const run = (id: string, date: string, workoutType: string, extra: Partial<AutofillAssignment> = {}): AutofillAssignment => ({ assignedWorkoutId: id, scheduledDate: date, workoutType, ...extra });

test('the untouched week drops the key sessions of that week only, keeps easy runs, races and other weeks', () => {
  const items = [
    run('t', '2026-12-01', 'tempo'),
    run('l', '2026-12-04T00:00:00', 'long'),
    run('e', '2026-12-02', 'easy'),
    run('r', '2026-12-05', 'race'),
    run('x', '2026-12-03', 'intervals', { status: 'Cancelled' }),
    run('o', '2026-12-08', 'tempo'),
  ];
  assert.deepEqual(withoutWeekKeySessions(items, '2026-11-29').map((item) => item.assignedWorkoutId), ['e', 'r', 'x', 'o']);
  assert.equal(weekHasKeySession(items, '2026-11-29'), true);
  assert.equal(weekHasKeySession([run('e', '2026-12-02', 'easy'), run('x', '2026-12-03', 'intervals', { status: 'cancelled' })], '2026-11-29'), false);
});

test('only quality sessions and long runs are saved, a catalog pick by its own name', () => {
  const suggestions = [
    { date: '2026-11-30', km: 9.96, kind: 'quality', templateId: 'tpl-1', code: 'HILL', name: 'Hills' },
    { date: '2026-12-01', km: 8, kind: 'easy' },
    { date: '2026-12-02', km: 10, kind: 'quality', custom: { steps: [], name: 'Fartlek', code: 'FRTK' } },
    { date: '2026-12-04', km: 20, kind: 'long', templateId: 'tpl-l' },
  ] as unknown as AutofillSuggestion[];
  assert.deepEqual(snapshotPicks(suggestions), [
    { date: '2026-11-30', kind: 'quality', templateId: 'tpl-1', code: 'HILL', name: 'Hills', distanceKm: 10, why: null },
    { date: '2026-12-02', kind: 'quality', templateId: null, code: 'FRTK', name: 'Fartlek', distanceKm: 10, why: null },
    { date: '2026-12-04', kind: 'long', templateId: 'tpl-l', code: null, name: null, distanceKm: 20, why: null },
  ]);
});

test('the same snapshot is sent once; a failed save can be sent again', () => {
  const key = snapshotKey('club', '2026-11-29', 'athlete-test-once', false, [{ date: '2026-11-30', kind: 'quality', templateId: 'tpl-1' }]);
  assert.deepEqual(takeUnsent([key]), [key]);
  assert.deepEqual(takeUnsent([key]), []);
  forgetSent([key]);
  assert.deepEqual(takeUnsent([key]), [key]);
  assert.notEqual(key, snapshotKey('club', '2026-11-29', 'athlete-test-once', true, []));
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unmatchedSessions, type SeasonSession } from './season-proposal.ts';

// Aviv, 2026-11-28: the coach's own tempo on Tuesday left the plan's tempo in place, so the week got two tempos.
const session = (role: 'key' | 'second', type: string, pace?: string): SeasonSession => ({ role, kind: type, label: type, km: 8, day: 1, library: { type, pace } });
const plan = [session('key', 'tempo', 'T'), session('second', 'intervals', 'I')];
const types = (list: SeasonSession[]) => list.map((item) => item.library?.type);

test("the coach's own session takes out the plan's session of its type", () => {
  assert.deepEqual(types(unmatchedSessions(plan, [{ workoutType: 'tempo', code: 'TMPO·20m@T' }])), ['intervals']);
  assert.deepEqual(types(unmatchedSessions(plan, [{ workoutType: 'intervals', code: 'INTV·5×1K@I' }])), ['tempo']);
  // The type is read from the code when the workout has none.
  assert.deepEqual(types(unmatchedSessions(plan, [{ workoutType: '', code: 'TMPO·20m@T' }])), ['intervals']);
});

test("a session of another type takes the plan's last one; two sessions leave nothing; none leaves the plan whole", () => {
  assert.deepEqual(types(unmatchedSessions(plan, [{ workoutType: 'fartlek', code: 'FRTK·10×1m' }])), ['tempo']);
  assert.deepEqual(unmatchedSessions(plan, [{ workoutType: 'hills' }, { workoutType: 'tempo' }]), []);
  assert.deepEqual(types(unmatchedSessions(plan, [])), ['tempo', 'intervals']);
});

test('two plan sessions of one type: the one at the pace of the coach session goes', () => {
  const both = [session('key', 'tempo', 'HM'), session('second', 'tempo', 'T')];
  assert.deepEqual(unmatchedSessions(both, [{ workoutType: 'tempo', code: 'TMPO·20m@T' }]).map((item) => item.library?.pace), ['HM']);
});

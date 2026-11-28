import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WeekProposalSeason } from '../../api/planning-contracts.ts';
import { unmatchedSessions, withCalendarRaces, type SeasonSession } from './season-proposal.ts';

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

// The coach, 2026-11-28: "races in the calendar must affect the season plan".
test('a calendar B or C race of the week joins the season week: near the long day it takes the long, else the key session', () => {
  const season = { races: [{ name: 'In plan', date: '2026-12-01', distanceKm: 10, priority: 'C', replacesKeySession: true }] } as unknown as WeekProposalSeason;
  const blocked = [
    { date: '2026-12-01', reason: 'race', title: 'In plan', racePriority: 'C' },
    { date: '2026-12-04', reason: 'race', title: 'Half', distanceKm: 21.1, racePriority: 'B' },
    { date: '2026-12-02', reason: 'race', title: 'Midweek', racePriority: '' },
    { date: '2026-12-03', reason: 'race', title: 'Goal', racePriority: 'A' },
    { date: '2026-12-03', reason: 'unavailable' },
    { date: '2026-12-11', reason: 'race', title: 'Next week', racePriority: 'B' },
  ];
  const races = withCalendarRaces(season, blocked, '2026-11-29').races;
  assert.deepEqual(races.map((race) => [race.name, race.priority, race.replacesKeySession, race.replacesLong ?? false]), [
    ['In plan', 'C', true, false],
    ['Half', 'B', false, true],
    ['Midweek', 'B', true, false],
  ]);
  assert.equal(withCalendarRaces(season, [], '2026-11-29'), season);
});

test('two plan sessions of one type: the one at the pace of the coach session goes', () => {
  const both = [session('key', 'tempo', 'HM'), session('second', 'tempo', 'T')];
  assert.deepEqual(unmatchedSessions(both, [{ workoutType: 'tempo', code: 'TMPO·20m@T' }]).map((item) => item.library?.pace), ['HM']);
});

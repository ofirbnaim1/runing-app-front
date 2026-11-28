import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProposalReviewRow } from '../../../api/proposal-review.ts';
import { athletesOf, countVerdicts, isKeyRow, rowVerdict, rowsOfWeek, weekRangeText, weekStartOf, weeksOf } from './proposal-review.ts';

// The coach, 2026-11-28: at this stage only quality sessions and long runs are measured.
test('only quality sessions and long runs are measured: easy runs, race days and warm-ups are not', () => {
  const key = (workoutType: string, kind?: string, origin?: string) => isKeyRow({ workoutType, origin, proposal: kind ? { date: '', kind, verdict: 'unchanged' } : null });
  assert.equal(key('tempo', 'quality'), true);
  assert.equal(key('long', 'long'), true);
  assert.equal(key('easy', 'easy', 'week_autofill'), false);
  assert.equal(key('race', 'race', 'week_autofill'), false);
  assert.equal(key('easy', 'warmup', 'week_autofill'), false);
  // A session scheduled by hand, outside the proposal, is a quality session unless its type says otherwise.
  assert.equal(key('intervals'), true);
  assert.equal(key(''), true);
  assert.equal(key('easy'), false);
  // An easy run scheduled where a quality session was proposed still counts: the proposal had a session there.
  assert.equal(key('easy', 'quality'), true);
});

const row = (athleteId: string, scheduledDate: string, verdict?: string, kind = 'quality'): ProposalReviewRow => ({
  assignedWorkoutId: `${athleteId}-${scheduledDate}-${verdict ?? 'manual'}`,
  athleteId,
  scheduledDate,
  name: 'n',
  code: 'c',
  workoutType: 'tempo',
  createdAt: '',
  proposal: verdict ? { date: scheduledDate, kind, verdict } : null,
});

test('a run without a stored proposal is manual; a proposal of kind none is added', () => {
  assert.equal(rowVerdict(row('a', '2026-11-30')), 'manual');
  assert.equal(rowVerdict(row('a', '2026-11-30', 'added', 'none')), 'added');
  assert.equal(rowVerdict(row('a', '2026-11-30', 'unchanged', 'none')), 'added');
  assert.equal(rowVerdict(row('a', '2026-11-30', 'replaced')), 'replaced');
  assert.equal(rowVerdict(row('a', '2026-11-30', 'something-new')), 'manual');
});

test('the week starts on Sunday', () => {
  assert.equal(weekStartOf('2026-11-29'), '2026-11-29');
  assert.equal(weekStartOf('2026-12-05'), '2026-11-29');
  assert.equal(weekStartOf('2026-12-06T08:00:00Z'), '2026-12-06');
  assert.equal(weekRangeText('2026-11-29'), '29.11–5.12');
});

test('percentages count only runs the proposal suggested', () => {
  const counts = countVerdicts([
    row('a', '2026-11-30', 'unchanged'), row('a', '2026-12-01', 'unchanged'), row('a', '2026-12-02', 'minor'),
    row('a', '2026-12-03', 'replaced'), row('a', '2026-12-04', 'added', 'none'), row('a', '2026-12-05'),
  ]);
  assert.equal(counts.total, 6);
  assert.equal(counts.proposed, 4);
  assert.equal(counts.keptPercent, 50);
  assert.equal(counts.closePercent, 75);
  assert.equal(counts.added, 1);
  assert.equal(counts.manual, 1);
});

test('nothing proposed gives no percentage, not zero', () => {
  const counts = countVerdicts([row('a', '2026-11-30')]);
  assert.equal(counts.keptPercent, null);
  assert.equal(counts.closePercent, null);
});

test('weeks are newest first and filter the rows', () => {
  const rows = [row('a', '2026-11-30', 'unchanged'), row('b', '2026-12-07', 'minor'), row('a', '2026-12-08')];
  assert.deepEqual(weeksOf(rows), ['2026-12-06', '2026-11-29']);
  assert.equal(rowsOfWeek(rows, '2026-12-06').length, 2);
  assert.equal(rowsOfWeek(rows, null).length, 3);
});

test('one line per athlete, sorted by name', () => {
  const rows = [row('b', '2026-11-30', 'unchanged'), row('a', '2026-11-30', 'replaced'), row('a', '2026-12-01', 'unchanged')];
  const athletes = athletesOf(rows, new Map([['a', 'אביב'], ['b', 'יובל']]));
  assert.deepEqual(athletes.map((item) => item.name), ['אביב', 'יובל']);
  assert.equal(athletes[0].counts.keptPercent, 50);
  assert.equal(athletes[1].counts.keptPercent, 100);
});

test('a proposed key session nothing was scheduled for counts once its day has passed', async () => {
  const { droppedCount } = await import('./proposal-review.ts');
  const unscheduled = [
    { athleteId: 'a', weekStart: '2026-11-29', pick: { date: '2026-11-30', kind: 'quality' } },
    { athleteId: 'a', weekStart: '2026-11-29', pick: { date: '2026-12-04', kind: 'long' } },
    { athleteId: 'b', weekStart: '2026-12-06', pick: { date: '2026-12-07', kind: 'quality' } },
  ];
  assert.equal(droppedCount(unscheduled, '2026-11-29', '2026-12-02'), 1);
  assert.equal(droppedCount(unscheduled, null, '2026-12-10'), 3);
  assert.equal(droppedCount(undefined, null, '2026-12-10'), 0);
});

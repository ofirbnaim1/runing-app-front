import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ProposalReviewResponse, ProposalReviewRow } from '../../../api/proposal-review.ts';
import { athleteWeeks, buildDebrief, debriefScore, familyOf, mainFinding, noteKeyOf, notesMap } from './proposal-debrief.ts';

// The coach, 2026-11-28: a debrief of every proposed session: what he did with it, a score, and the conclusion.
const row = (id: string, date: string, code: string, proposal: ProposalReviewRow['proposal'], extra: Partial<ProposalReviewRow> = {}): ProposalReviewRow => ({
  assignedWorkoutId: id, athleteId: 'a', scheduledDate: date, name: id, code, workoutType: code.startsWith('LONG') ? 'long' : 'tempo', createdAt: '', proposal, ...extra,
});
const proposed = (date: string, code: string, verdict: string, changes: string[], extra: object = {}) => ({ date, kind: code.startsWith('LONG') ? 'long' : 'quality', code, verdict, changes, source: 'week', ...extra });

const review: Pick<ProposalReviewResponse, 'rows' | 'unscheduled' | 'weeks'> = {
  rows: [
    row('kept', '2026-11-30', 'HILL·8×60s', proposed('2026-11-30', 'HILL·8×60s', 'unchanged', [], { why: 'first step' })),
    row('day', '2026-12-01', 'TMPO·20m@T', proposed('2026-11-30', 'TMPO·20m@T', 'minor', ['day'])),
    row('dose', '2026-12-02', 'INTV·6×1K', proposed('2026-12-02', 'INTV·5×1K', 'minor', ['code'])),
    row('same', '2026-12-02', 'INTV·5×1.5K', proposed('2026-12-02', 'INTV·5×800', 'replaced', ['workout'])),
    row('other', '2026-12-02', 'FRTK·4×2m', proposed('2026-12-02', 'TMPO·2×10m', 'replaced', ['workout'])),
    row('long', '2026-12-04', 'LONG·16K', proposed('2026-12-04', 'LONG·16K', 'replaced', ['distance'], { distanceKm: 26 }), { distanceKm: 16 }),
    row('added', '2026-12-03', 'PROG·8K', { date: '2026-12-03', kind: 'none', verdict: 'added', source: 'week' }),
    row('easy', '2026-12-01', 'EASY', null, { workoutType: 'easy' }),
  ],
  unscheduled: [
    { athleteId: 'a', weekStart: '2026-11-29', pick: { date: '2026-11-30', kind: 'quality', code: 'REPS·8×200', why: 'speed' } },
    { athleteId: 'a', weekStart: '2026-11-29', pick: { date: '2026-12-01', kind: 'quality', code: 'HILL·6×90s' } },
    { athleteId: 'a', weekStart: '2026-11-29', pick: { date: '2026-12-05', kind: 'long', code: 'LONG·20K' } },
  ],
  weeks: [{ athleteId: 'a', weekStart: '2026-11-29', source: 'app', savedAt: '', context: { goalName: 'Half', seasonWeek: 1, seasonWeeks: 6 } }],
};

test('every key session gets a status, a finding and a score; easy runs are left out', () => {
  const rejected = new Map([['a|2026-11-29', new Set(['2026-12-01'])]]);
  const items = buildDebrief(review, '2026-12-03', rejected);
  const by = new Map(items.map((item) => [item.key.includes('|') ? item.proposed!.code! : item.key, item]));
  const got = (key: string) => [by.get(key)!.status, by.get(key)!.finding, by.get(key)!.score];
  assert.deepEqual(got('kept'), ['kept', 'fit', 100]);
  assert.deepEqual(got('day'), ['edited', 'day', 90]);
  assert.deepEqual(got('dose'), ['edited', 'dose', 75]);
  assert.deepEqual(got('same'), ['replaced', 'same_type', 50]);
  assert.deepEqual(got('other'), ['replaced', 'other_type', 25]);
  assert.deepEqual(got('long'), ['replaced', 'long_length', 50]);
  assert.deepEqual(got('added'), ['added', 'missing', 0]);
  assert.deepEqual(got('REPS·8×200'), ['dropped', 'not_needed', 0]);
  assert.deepEqual(got('HILL·6×90s'), ['rejected', 'rejected', 0]);
  assert.deepEqual(got('LONG·20K'), ['pending', 'pending', null]);
  assert.equal(by.has('easy'), false);
  assert.equal(by.get('kept')!.why, 'first step');
  assert.equal(by.get('REPS·8×200')!.why, 'speed');
  // Pending entries do not count in the score.
  assert.equal(debriefScore(items), Math.round((100 + 90 + 75 + 50 + 25 + 50 + 0 + 0 + 0) / 9));
});

test('a session with no comparison: missing from a measured week, not measured in a week with no saved proposal', () => {
  const rows = [row('m1', '2026-11-30', 'TMPO', null), row('m2', '2026-12-07', 'TMPO', null)];
  const items = buildDebrief({ rows, unscheduled: [], weeks: review.weeks }, '2026-12-10');
  assert.deepEqual(items.map((item) => [item.key, item.status, item.score]), [['m1', 'added', 0], ['m2', 'unmeasured', null]]);
});

test('one block per athlete and week, with the goal context, the score and the most common finding', () => {
  const items = buildDebrief(review, '2026-12-03');
  const [block] = athleteWeeks(items, new Map([['a', 'Dana']]), review.weeks);
  assert.equal(block.name, 'Dana');
  assert.equal(block.context?.goalName, 'Half');
  assert.equal(block.counts.kept, 1);
  assert.deepEqual(block.main, { finding: 'not_needed', count: 2 });
  assert.equal(mainFinding([{ finding: 'fit', score: 100 }]), null);
});

test('the family is the Latin prefix of the code', () => {
  assert.equal(familyOf('TMPO·20m@T'), 'TMPO');
  assert.equal(familyOf(' intv·5×1K'), 'INTV');
  assert.equal(familyOf('ריצה'), '');
  assert.equal(familyOf(null), '');
});

// The coach, 2026-11-28: his own note on each entry, so I learn why he approved, rejected or changed it.
test('a note on a proposed session keeps its key once the session is scheduled', () => {
  const pending = { key: 'a|2026-12-02|quality|t1', proposed: { date: '2026-12-02', code: 'INTV·5×1K' } };
  const scheduled = { key: 'w-77', proposed: { date: '2026-12-02', code: 'INTV·6×1K' } };
  assert.equal(noteKeyOf(pending), 'p:2026-12-02:INTV');
  assert.equal(noteKeyOf(scheduled), noteKeyOf(pending));
  assert.equal(noteKeyOf({ key: 'w-9', proposed: null }), 'a:w-9');
});

test('notes are found by athlete, week and entry', () => {
  const map = notesMap([{ athleteId: 'a', weekStart: '2026-11-29', itemKey: 'a:w-9', text: 'הוא חזר מפציעה' }]);
  assert.equal(map.get('a|2026-11-29|a:w-9'), 'הוא חזר מפציעה');
  assert.equal(notesMap().size, 0);
});

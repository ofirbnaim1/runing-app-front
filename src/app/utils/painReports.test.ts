import assert from 'node:assert/strict';
import test from 'node:test';
import { recentPainReports } from './painReports.ts';

const feedback = (pain: boolean, updatedAt = '2026-10-10T08:00:00Z') => ({
  rpe: 5, note: null, pain, painNote: pain ? 'knee' : null, painPoints: [], submittedAt: updatedAt, updatedAt,
});

test('pain reports of the last 7 days (the inbox window), newest first, on any run; no pain or older runs are left out', () => {
  const rows = [
    { id: 'old', date: '2026-10-11', athleteFeedback: feedback(true) },
    { id: 'edge', date: '2026-10-12', athleteFeedback: feedback(true) },
    { id: 'none', date: '2026-10-16', athleteFeedback: feedback(false) },
    { id: 'nofb', date: '2026-10-17', athleteFeedback: null },
    { id: 'early', date: '2026-10-16T06:00:00', athleteFeedback: feedback(true, '2026-10-16T07:00:00Z') },
    { id: 'late', date: '2026-10-16T18:00:00', athleteFeedback: feedback(true, '2026-10-16T19:00:00Z') },
    { id: 'future', date: '2026-10-20', athleteFeedback: feedback(true) },
  ];
  assert.deepEqual(recentPainReports(rows, '2026-10-18').map((row) => row.id), ['late', 'early', 'edge']);
  assert.deepEqual(recentPainReports([], '2026-10-18'), []);
});

test('a pain report 13 days old is off the athlete page (Ofir, 21.10 seen on 3.11)', () => {
  const rows = [{ id: 'intv', date: '2026-10-21', athleteFeedback: feedback(true) }];
  assert.deepEqual(recentPainReports(rows, '2026-11-03'), []);
  assert.deepEqual(recentPainReports(rows, '2026-10-27').map((row) => row.id), ['intv']);
});

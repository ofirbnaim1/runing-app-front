import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildPersonalRecordRows } from './personal-records.ts';

const entry = (timeSeconds: number | null, date = '') => ({ timeSeconds, date, eventLocation: '', notes: '' });

test('only distances with a real time are listed, with their dates', () => {
  const rows = buildPersonalRecordRows({
    personalRecords: { fiveKm: entry(1200, '2026-05-01'), tenKm: entry(null), halfMarathon: entry(0), marathon: entry(null) },
    personalBests: { fiveKm: 1200, tenKm: null, halfMarathon: null, marathon: null },
  });
  assert.deepEqual(rows, [{ key: 'fiveKm', label: '5K', timeSeconds: 1200, date: '2026-05-01' }]);
});

test('falls back to the bare personal best when the record has no time; no data gives no rows', () => {
  const rows = buildPersonalRecordRows({
    personalRecords: undefined as never,
    personalBests: { fiveKm: null, tenKm: 2500, halfMarathon: null, marathon: null },
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, '');
  assert.deepEqual(buildPersonalRecordRows(null), []);
});

test('the coach athlete view shows the card in the top row', () => {
  const view = readFileSync('src/app/screens/PlanningAthleteView.tsx', 'utf8');
  assert.ok(view.indexOf('<PersonalRecordsCard') > 0 && view.indexOf('<PersonalRecordsCard') < view.indexOf('<GoalsTimelineCard'));
});

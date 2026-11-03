import assert from 'node:assert/strict';
import test from 'node:test';
import { confettiPieces, markRecordSeen, recordLine, recordToCelebrate } from './new-record.ts';

const record = { proposalId: 'p1', distanceKm: 10, timeSeconds: 2480, date: '2026-11-01', approvedAt: '2026-11-02T08:00:00Z' };

test('a new record is celebrated once per device', () => {
  assert.equal(recordToCelebrate(record, []), record);
  assert.equal(recordToCelebrate(record, ['p1']), null);
  assert.equal(recordToCelebrate(null, []), null);
  assert.equal(recordToCelebrate({ ...record, timeSeconds: 0 }, []), null);
  assert.deepEqual(markRecordSeen(['p0', 'p1'], 'p1'), ['p0', 'p1']);
  assert.equal(markRecordSeen(Array.from({ length: 12 }, (_, i) => `x${i}`), 'p1').length, 10);
});

test('the popup shows only time and distance', () => {
  assert.deepEqual(recordLine(record), { time: '41:20', distance: '10 km' });
  assert.deepEqual(recordLine({ distanceKm: 21.0975, timeSeconds: 5400 }), { time: '1:30:00', distance: 'Half marathon' });
});

test('confetti is spread across the screen and the same on every render', () => {
  const pieces = confettiPieces();
  assert.equal(pieces.length, 36);
  assert.deepEqual(pieces, confettiPieces());
  assert.ok(pieces.every((piece) => piece.left > 0 && piece.left < 100));
  assert.equal(new Set(pieces.map((piece) => piece.left)).size, 36);
});

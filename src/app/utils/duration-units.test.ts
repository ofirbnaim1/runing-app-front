import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDurationUnits } from './formatters.ts';
import { parseIntervalPattern } from './intervalPattern.ts';
import { parsePart, partText } from '../components/planning/fartlek-shapes.ts';
import { parseLibraryQuery } from '../components/coach-board/library-search.ts';
import { parsePaceInput, offsetText } from '../components/coach-board/assign-flow.ts';

test('durations are written with m and s attached to the number', () => {
  assert.equal(formatDurationUnits(1800), '30m');
  assert.equal(formatDurationUnits(20), '20s');
  assert.equal(formatDurationUnits(60), '1m');
  assert.equal(formatDurationUnits(90), '90s');
  assert.equal(formatDurationUnits(119), '119s');
  assert.equal(formatDurationUnits(120), '2m');
  assert.equal(formatDurationUnits(150), '2m30s');
  assert.equal(formatDurationUnits(null), '—');
  assert.equal(partText(90), '90s');
  assert.equal(partText(180), '3m');
});

test('parsers read both the new m/s and the old marks', () => {
  assert.equal(parsePart('3m'), 180);
  assert.equal(parsePart('2m30s'), 150);
  assert.equal(parsePart('90s'), 90);
  assert.equal(parsePart('3′'), 180);
  assert.equal(parsePart('1′30″'), 90);
  assert.equal(parsePaceInput('+5s', 208), 5);
  assert.equal(parsePaceInput('-5″', 208), -5);
  assert.equal(offsetText(5).includes('s'), true);
  assert.deepEqual(parseIntervalPattern('Fartlek 10×3m/1m')?.work, { kind: 'time', seconds: 180 });
  assert.deepEqual(parseIntervalPattern('Fartlek 10×1′/1′')?.work, { kind: 'time', seconds: 60 });
  assert.deepEqual(parseIntervalPattern('8x400m/200m')?.work, { kind: 'distance', meters: 400 });
  assert.deepEqual(parseIntervalPattern('12x30s/30s')?.rest, { kind: 'time', seconds: 30 });
  const query = parseLibraryQuery('5x3m 40m');
  assert.equal(query[0].kind, 'structure');
  assert.equal((query[0] as { structure: { seconds: number | null } }).structure.seconds, 180);
  assert.equal(query[1].kind, 'duration');
  const meters = parseLibraryQuery('6x800m')[0] as { structure: { meters: number | null } };
  assert.equal(meters.structure.meters, 800);
});

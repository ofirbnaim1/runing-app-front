import assert from 'node:assert/strict';
import test from 'node:test';
import { splitCadences } from './splitCadence.ts';

test('splitCadences averages the cadence samples inside each split window', () => {
  const splits = [{ distanceMeters: 1000 }, { distanceMeters: 1000 }, { distanceMeters: 500 }];
  const points = [
    { t: 0, d: 0, cad: 170 },
    { t: 100, d: 500, cad: 174 },
    { t: 200, d: 1000, cad: 180 },
    { t: 300, d: 1500, cad: 184 },
    { t: 400, d: 2200, cad: null },
  ];
  assert.deepEqual(splitCadences(splits, points), [172, 182, null]);
});

test('splitCadences returns null per split when the stream has no cadence', () => {
  assert.deepEqual(splitCadences([{ distanceMeters: 1000 }], [{ t: 0, d: 10 }]), [null]);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { PersonalRecordSetDto } from '../api/contracts';
import { buildPersonalBestTiles } from './me.ts';
import { bestVdot, strongestBestKey } from './personalBestStrength.ts';

const entry = (timeSeconds: number | null, approvalStatus: '' | 'pending' | 'rejected' = '') => ({ timeSeconds, date: '', eventLocation: '', notes: '', approvalStatus });
// 5K 22:47, 10K 44:06, HM 1:37:36, M 3:23:37 (a real athlete's bests): the half marathon is the strongest.
const records: PersonalRecordSetDto = { fiveKm: entry(1367), tenKm: entry(2646), fifteenKm: entry(null), halfMarathon: entry(5856), marathon: entry(12217) };

test('coach tiles: the VDOT of each best, one decimal', () => {
  assert.deepEqual(buildPersonalBestTiles(records, null).map(bestVdot), [42.7, 46.3, null, 46.4, 46.2]);
});

test('coach tiles: the strongest best is framed; a rejected best does not count; a single best frames nothing', () => {
  assert.equal(strongestBestKey(buildPersonalBestTiles(records, null)), 'halfMarathon');
  assert.equal(strongestBestKey(buildPersonalBestTiles({ ...records, halfMarathon: entry(5856, 'rejected') }, null)), 'tenKm');
  assert.equal(strongestBestKey(buildPersonalBestTiles({ ...records, tenKm: entry(null), halfMarathon: entry(null), marathon: entry(null) }, null)), null);
});

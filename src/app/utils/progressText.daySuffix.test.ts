import assert from 'node:assert/strict';
import test from 'node:test';
import { withoutDaySuffix } from './progressText.ts';

test('the runs table drops the day a planned title ends with, and never cuts the name', () => {
  assert.equal(withoutDaySuffix('FRTK·8K+9×(1.6K/400m) - Fri 27'), 'FRTK·8K+9×(1.6K/400m)');
  assert.equal(withoutDaySuffix('EASY·4K - Tue 17/11'), 'EASY·4K');
  assert.equal(withoutDaySuffix('FRTK·4×(1K@3:40+1K@3:30+1K@3:20)'), 'FRTK·4×(1K@3:40+1K@3:30+1K@3:20)');
  assert.equal(withoutDaySuffix('Morning Run - Tel Aviv'), 'Morning Run - Tel Aviv');
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(import.meta.dirname, 'AthleteEstimateBreakdown.tsx'), 'utf8');

test('athlete estimate breakdown exposes accessible expansion and repeat details', () => {
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /Estimated step breakdown/);
  assert.match(source, /Repeat ×/);
  assert.match(source, /summary\.children/);
  assert.match(source, /formatVdotTargetLabel/);
  assert.match(source, />VDOT</);
  assert.match(source, /Pace unavailable/);
});

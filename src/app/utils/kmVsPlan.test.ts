import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOverPlan, kmVsPlan } from './kmVsPlan.ts';

test('under the plan: done of planned', () => {
  assert.equal(kmVsPlan(12, 29), '12 of 29 km');
  assert.equal(kmVsPlan(29.2, 29), '29 of 29 km', 'equal as shown is not past the plan');
});

test('past the plan: never "72 of 29"', () => {
  assert.equal(kmVsPlan(72, 29), '72 km · 29 planned');
  assert.equal(kmVsPlan(72, 29, { kind: 'target' }), '72 km · target 29');
});

test('the check follows the format on screen', () => {
  assert.equal(isOverPlan(11.34, 11.3, (km) => km.toFixed(1)), false);
  assert.equal(isOverPlan(11.4, 11.3, (km) => km.toFixed(1)), true);
});

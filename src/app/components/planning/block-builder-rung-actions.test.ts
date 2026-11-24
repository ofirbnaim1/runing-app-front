import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const builder = readFileSync(new URL('./BlockBuilder.tsx', import.meta.url), 'utf8');

test('every rung of a sequence has its own copy and remove, like a work block', () => {
  assert.match(builder, /data-testid="bb-duplicate-rung"/);
  assert.match(builder, /data-testid="bb-remove-rung"/);
  // Remove stays visible and is disabled at two rungs, instead of disappearing.
  assert.match(builder, /disabled=\{!canRemove\}/);
  assert.match(builder, /canRemove=\{block\.rungs\.length > 2\}/);
});

test('a copied rung lands right after the one it was copied from', () => {
  assert.match(builder, /rungs: \[\.\.\.block\.rungs\.slice\(0, index \+ 1\), \{ \.\.\.rung \}, \.\.\.block\.rungs\.slice\(index \+ 1\)\]/);
});

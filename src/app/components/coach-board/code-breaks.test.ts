import assert from 'node:assert/strict';
import test from 'node:test';
import { codeBreaks } from './code-breaks.ts';

test('a long code may break after "›" and "·" and never after the "-" of a pace offset', () => {
  const code = 'FRTK·1K@T+5s›600@T-10s›1K@T+3s';
  const out = codeBreaks(code);
  assert.equal(out.replace(/[​⁠]/g, ''), code, 'the visible text is unchanged');
  assert.equal(out, 'FRTK·​1K@T+5s›​600@T-⁠10s›​1K@T+3s');
});

test('a distance ladder keeps its own hyphens breakable', () => {
  assert.equal(codeBreaks('INTV·3×(200-400-600@5K+90s)'), 'INTV·​3×(200-400-600@5K+90s)');
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { placeTip } from './app-tooltip-place.ts';

const viewport = { width: 1280, height: 800 };

test('the bubble sits above the element, centred, arrow under the middle', () => {
  const pos = placeTip({ left: 600, top: 400, width: 40, height: 20 }, { width: 120, height: 30 }, viewport);
  assert.equal(pos.side, 'top');
  assert.equal(pos.left, 560);
  assert.equal(pos.top, 400 - 8 - 30);
  assert.equal(pos.arrow, 60);
});

test('no room above: the bubble opens below', () => {
  const pos = placeTip({ left: 600, top: 10, width: 40, height: 20 }, { width: 120, height: 30 }, viewport);
  assert.equal(pos.side, 'bottom');
  assert.equal(pos.top, 38);
});

test('at the screen edge the bubble stays inside, the arrow still points at the element', () => {
  const pos = placeTip({ left: 1260, top: 400, width: 16, height: 16 }, { width: 200, height: 30 }, viewport);
  assert.equal(pos.left, 1280 - 200 - 8);
  assert.ok(pos.arrow > 150 && pos.arrow <= 188);
  const start = placeTip({ left: 0, top: 400, width: 16, height: 16 }, { width: 200, height: 30 }, viewport);
  assert.equal(start.left, 8);
  assert.equal(start.arrow, 12);
});

test('the app draws the bubble once, for every screen', () => {
  const app = readFileSync(new URL('../../App.tsx', import.meta.url), 'utf8');
  assert.match(app, /<AppTooltip \/>/);
});

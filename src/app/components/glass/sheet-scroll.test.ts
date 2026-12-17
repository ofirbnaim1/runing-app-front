import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openRowScrollDelta } from './sheet-scroll.ts';

const view = { top: 100, bottom: 700 };

test('an open row already in view does not move the sheet', () => {
  assert.equal(openRowScrollDelta({ top: 200, bottom: 500 }, view), 0);
});

test('a row whose header went above the view (the row open over it closed) comes down to its header', () => {
  assert.equal(openRowScrollDelta({ top: -150, bottom: 250 }, view), -258);
});

test('an editor that runs past the bottom is brought up, but the header never leaves the top', () => {
  assert.equal(openRowScrollDelta({ top: 500, bottom: 800 }, view), 108);
  assert.equal(openRowScrollDelta({ top: 400, bottom: 1400 }, view), 292);
});

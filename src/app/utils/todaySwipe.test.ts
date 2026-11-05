import assert from 'node:assert/strict';
import test from 'node:test';
import { SWIPE_PX, swipeCloses, swipeOffset } from './todaySwipe.ts';

test('only a left swipe past the line closes a row', () => {
  assert.equal(swipeCloses(-SWIPE_PX, 'handled'), true);
  assert.equal(swipeCloses(-SWIPE_PX + 1, 'handled'), false);
  assert.equal(swipeCloses(SWIPE_PX * 3, 'handled'), false);
});

test('a row that closes only by review or approval never closes by swipe', () => {
  assert.equal(swipeCloses(-400, 'locked'), false);
});

test('the row follows a left swipe and barely moves on a right swipe', () => {
  assert.equal(swipeOffset(-96, 'handled'), -96);
  assert.equal(swipeOffset(400, 'handled'), 14);
  assert.equal(swipeOffset(400, 'locked'), 14);
});

test('a locked row opens enough for its sentence and stops there', () => {
  assert.equal(swipeOffset(-100, 'locked'), -140);
  assert.equal(swipeOffset(-400, 'locked'), -160);
});

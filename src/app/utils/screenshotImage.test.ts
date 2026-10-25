import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SCREENSHOT_QUALITIES,
  SCREENSHOT_TARGET_BYTES,
  nextScreenshotAttempt,
  phoneFrameGeometry,
  screenshotFileName,
} from './screenshotImage.ts';
import { canSendComment, commentImageState, makeOptimisticMessage, validateComment } from './workoutThread.ts';
import { createMemoryStorage } from '../preview/athleteViewRealm.ts';

test('the phone frame scales with the capture and keeps the island at the top', () => {
  const frame = phoneFrameGeometry(780, 1688);
  assert.equal(frame.bezel, 28);
  assert.equal(frame.width, 780 + 56);
  assert.equal(frame.statusBar, 108);
  assert.equal(frame.height, 1688 + 108 + 56);
  assert.equal(frame.outerRadius, frame.innerRadius + frame.bezel);
  assert.ok(frame.island);
  assert.equal(frame.island.x, Math.round((frame.width - frame.island.width) / 2));
  // The island sits inside the status bar, above the first pixel of the app.
  assert.ok(frame.island.y + frame.island.height <= frame.bezel + frame.statusBar);
  const strip = phoneFrameGeometry(390, 100);
  assert.equal(strip.island, null);
  assert.equal(strip.statusBar, 0);
});

test('encoding steps down the quality, then the size, until it fits 3 MB', () => {
  assert.equal(nextScreenshotAttempt(0.9, SCREENSHOT_TARGET_BYTES, 1), null);
  assert.deepEqual(nextScreenshotAttempt(0.9, SCREENSHOT_TARGET_BYTES + 1, 1), { quality: SCREENSHOT_QUALITIES[1], scale: 1 });
  const lowest = SCREENSHOT_QUALITIES[SCREENSHOT_QUALITIES.length - 1];
  const shrink = nextScreenshotAttempt(lowest, SCREENSHOT_TARGET_BYTES * 4, 1);
  assert.ok(shrink && shrink.quality === lowest && shrink.scale < 0.5 + 1e-9 && shrink.scale >= 0.47);
  assert.equal(nextScreenshotAttempt(lowest, SCREENSHOT_TARGET_BYTES * 4, 0.3), null);
});

test('the download name carries the athlete and the time', () => {
  const now = new Date(2026, 9, 25, 7, 5);
  assert.equal(screenshotFileName('Noa Levi', now, 'image/webp'), 'runcompare-noa-levi-2026-10-25-0705.webp');
  assert.equal(screenshotFileName('נועה', now, 'image/jpeg'), 'runcompare-נועה-2026-10-25-0705.jpg');
  assert.equal(screenshotFileName('  ', now, 'image/png'), 'runcompare-athlete-2026-10-25-0705.png');
});

test('a message with a screenshot may have no text', () => {
  assert.equal(validateComment('  ').ok, false);
  assert.deepEqual(validateComment('  ', true), { ok: true, text: '' });
  assert.equal(canSendComment('', true), true);
});

test('the screenshot shows until it expires, then only the text remains', () => {
  const now = new Date('2026-10-25T08:00:00Z');
  const image = { url: 'https://x/img.webp', expiresAt: '2026-10-25T09:00:00Z', expired: false };
  assert.deepEqual(commentImageState({ image }, now), { kind: 'shown', url: image.url });
  assert.deepEqual(commentImageState({ image }, new Date('2026-10-25T09:00:00Z')), { kind: 'expired' });
  assert.deepEqual(commentImageState({ image: { ...image, url: null, expired: true } }, now), { kind: 'expired' });
  assert.deepEqual(commentImageState({ image: null }, now), { kind: 'none' });
  const sending = makeOptimisticMessage('', { role: 'coach', name: 'Coach' }, now, 'local-1', 'blob:abc');
  assert.deepEqual(commentImageState(sending, now), { kind: 'shown', url: 'blob:abc' });
});

test('the preview frame storage is a private copy', () => {
  const seed = createMemoryStorage();
  seed.setItem('token', 'coach');
  const memory = createMemoryStorage(seed);
  memory.setItem('rc-athlete-email', 'runner@example.com');
  memory.removeItem('token');
  assert.equal(seed.getItem('token'), 'coach');
  assert.equal(seed.getItem('rc-athlete-email'), null);
  assert.equal(memory.length, 1);
  assert.equal(memory.key(0), 'rc-athlete-email');
});

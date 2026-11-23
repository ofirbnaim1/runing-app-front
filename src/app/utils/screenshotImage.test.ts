import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SCREENSHOT_QUALITIES,
  SCREENSHOT_TARGET_BYTES,
  nextScreenshotAttempt,
  screenshotFileName,
} from './screenshotImage.ts';
import { canSendComment, commentImageState, makeOptimisticMessage, validateComment } from './workoutThread.ts';
import { createMemoryStorage } from '../preview/athleteViewRealm.ts';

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
  assert.equal(screenshotFileName('Noa Levi', now, 'image/webp'), 'ofir-s-running-club-noa-levi-2026-10-25-0705.webp');
  assert.equal(screenshotFileName('נועה', now, 'image/jpeg'), 'ofir-s-running-club-נועה-2026-10-25-0705.jpg');
  assert.equal(screenshotFileName('  ', now, 'image/png'), 'ofir-s-running-club-athlete-2026-10-25-0705.png');
  // A club that renamed the app gets its own name on the file.
  assert.equal(screenshotFileName('Noa', now, 'image/png', 'Tel Aviv Runners'), 'tel-aviv-runners-noa-2026-10-25-0705.png');
});

// 2026-11-23, owner: the app has one name. "RunCompare" is an old code name and never reaches a person.
test('nothing a person reads carries the old code name', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const { join } = await import('node:path');
  const visible = /['"`>][^'"`<>\n]*Run ?Compare[^'"`<>\n]*['"`<]/;
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);
  const offenders = [...walk('src/app/i18n'), 'index.html', 'vite.config.ts', 'public/docs/workout-review-spec.html']
    .filter((file) => /\.(ts|tsx|html)$/.test(file) && !file.endsWith('.test.ts'))
    .filter((file) => visible.test(readFileSync(file, 'utf8')));
  assert.deepEqual(offenders, []);
  assert.doesNotMatch(readFileSync('src/app/utils/screenshotImage.ts', 'utf8'), /runcompare-/);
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

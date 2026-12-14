import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { savesThroughShareSheet } from './saveImage.ts';

const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', platform: 'iPhone', maxTouchPoints: 5 };
const ipad = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', platform: 'MacIntel', maxTouchPoints: 5 };
const android = { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0 Mobile', platform: 'Linux armv81', maxTouchPoints: 5 };
const windows = { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0', platform: 'Win32', maxTouchPoints: 0 };

// 2026-12-14: an athlete tapped "save" on her iPhone; the app said "saved" and iOS opened the file viewer
// ("open in Preview"), with the image in Files instead of Photos.
test('on an iPhone or iPad saving an image opens the share sheet; elsewhere it downloads', () => {
  assert.equal(savesThroughShareSheet(true, iphone), true);
  assert.equal(savesThroughShareSheet(true, ipad), true);
  assert.equal(savesThroughShareSheet(true, android), false);
  assert.equal(savesThroughShareSheet(true, windows), false);
  // No share sheet for files: the download stays the only way.
  assert.equal(savesThroughShareSheet(false, iphone), false);
  assert.equal(savesThroughShareSheet(true, null), false);
});

test('both share screens save through the share sheet before they download', () => {
  const composer = readFileSync('src/app/components/share/ShareComposer.tsx', 'utf8');
  const cards = readFileSync('src/app/components/share/ShareScreenCards.tsx', 'utf8');
  assert.match(composer, /if \(savesThroughShareSheet\(canNativeShare\)\) \{ onShare\(\); return; \}\s*files\.forEach\(\(one\) => saveBlob/);
  assert.match(cards, /if \(savesThroughShareSheet\(canNativeShare\)\) \{ share\(\); return; \}\s*const link = document\.createElement\('a'\)/);
});

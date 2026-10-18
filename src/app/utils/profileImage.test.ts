import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  centeredOffset, clampOffset, clampZoom, coverScale, cropSourceRect, encodeUnderLimit, outputSide,
  pinchDistance, validatePickedImage, workingSize, zoomAround,
} from './profileImage.ts';

const MB = 1024 * 1024;

test('validatePickedImage accepts normal phone photos of any realistic size', () => {
  assert.equal(validatePickedImage({ name: 'IMG_1.jpg', type: 'image/jpeg', size: 9 * MB }), '');
  assert.equal(validatePickedImage({ name: 'IMG_1.HEIC', type: 'image/heic', size: 4 * MB }), '');
  assert.equal(validatePickedImage({ name: 'IMG_2.heic', type: '', size: 4 * MB }), '');
  assert.equal(validatePickedImage({ name: 'a.png', type: 'image/png', size: 12 * MB }), '');
});

test('validatePickedImage rejects empty, non-image and huge files with a Hebrew message', () => {
  setLang('he');
  for (const file of [
    { name: 'a.jpg', type: 'image/jpeg', size: 0 },
    { name: 'a.pdf', type: 'application/pdf', size: 1000 },
    { name: 'a.txt', type: '', size: 1000 },
    { name: 'a.jpg', type: 'image/jpeg', size: 41 * MB },
  ]) {
    assert.match(validatePickedImage(file), /[֐-׿]/);
  }
  assert.match(validatePickedImage(null), /[֐-׿]/);
  setLang('en');
});

test('workingSize downscales large photos by the longest side and never enlarges small ones', () => {
  assert.deepEqual(workingSize({ width: 4032, height: 3024 }), { width: 2048, height: 1536 });
  assert.deepEqual(workingSize({ width: 3024, height: 4032 }), { width: 1536, height: 2048 });
  assert.deepEqual(workingSize({ width: 800, height: 600 }), { width: 800, height: 600 });
});

test('clampOffset keeps the photo covering the viewport', () => {
  const image = { width: 400, height: 200 };
  const scale = coverScale(image, 100);
  assert.equal(scale, 0.5);
  assert.deepEqual(clampOffset({ x: 50, y: 50 }, image, 100, scale), { x: 0, y: 0 });
  assert.deepEqual(clampOffset({ x: -500, y: -500 }, image, 100, scale), { x: -100, y: 0 });
  assert.deepEqual(centeredOffset(image, 100, scale), { x: -50, y: 0 });
});

test('the crop rect is exactly the part of the photo the preview shows', () => {
  const image = { width: 400, height: 200 };
  const viewport = 100;
  const scale = coverScale(image, viewport) * 2;
  const offset = centeredOffset(image, viewport, scale);
  const rect = cropSourceRect(offset, viewport, scale);
  assert.deepEqual(rect, { sx: 150, sy: 50, side: 100 });
  assert.equal(offset.x + rect.sx * scale, 0);
  assert.equal(offset.x + (rect.sx + rect.side) * scale, viewport);
});

test('zoomAround keeps the point under the finger fixed and stays clamped', () => {
  const image = { width: 400, height: 400 };
  const viewport = 100;
  const s1 = coverScale(image, viewport);
  const o1 = centeredOffset(image, viewport, s1);
  const focus = { x: 25, y: 75 };
  const before = { x: (focus.x - o1.x) / s1, y: (focus.y - o1.y) / s1 };
  const s2 = s1 * 3;
  const o2 = zoomAround(o1, s1, s2, focus, image, viewport);
  const after = { x: (focus.x - o2.x) / s2, y: (focus.y - o2.y) / s2 };
  assert.ok(Math.abs(before.x - after.x) < 1e-9);
  assert.ok(Math.abs(before.y - after.y) < 1e-9);
  assert.ok(o2.x <= 0 && o2.y <= 0 && o2.x >= viewport - 400 * s2 && o2.y >= viewport - 400 * s2);
  const o3 = zoomAround(o2, s2, s1, { x: 0, y: 0 }, image, viewport);
  assert.deepEqual(o3, { x: 0, y: 0 });
});

test('outputSide caps at 512 and never upscales a small crop', () => {
  assert.equal(outputSide(1500), 512);
  assert.equal(outputSide(300.7), 300);
  assert.equal(outputSide(0), 1);
});

test('clampZoom and pinchDistance', () => {
  assert.equal(clampZoom(0.2), 1);
  assert.equal(clampZoom(9), 4);
  assert.equal(clampZoom(Number.NaN), 1);
  assert.equal(pinchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

test('encodeUnderLimit lowers quality until the file fits, and reports when nothing fits', async () => {
  const calls: number[] = [];
  const ok = await encodeUnderLimit(async (q) => { calls.push(q); return { size: Math.round(q * 3_000_000) }; });
  assert.equal(ok.fits, true);
  assert.deepEqual(calls, [0.9, 0.8, 0.7, 0.55]);
  assert.ok(ok.blob && ok.blob.size <= 1_800_000);

  const never = await encodeUnderLimit(async () => ({ size: 5_000_000 }));
  assert.equal(never.fits, false);
  assert.equal(never.blob?.size, 5_000_000);

  const failing = await encodeUnderLimit(async () => null);
  assert.deepEqual(failing, { blob: null, fits: false });
});

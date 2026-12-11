import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStructureBars, mainSetOf, coverRect, buildShareStats, elevationGain, fitPreview, formatShareDuration, formatSharePace, projectRoute, projectSeries, resolveShareSize, SHARE_SIZES } from './shareCardModel.ts';

test('size presets are story 1080x1920 and a 4:5 post 1080x1350 (the square is gone)', () => {
  assert.deepEqual([SHARE_SIZES.story.width, SHARE_SIZES.story.height], [1080, 1920]);
  assert.deepEqual([SHARE_SIZES.post.width, SHARE_SIZES.post.height], [1080, 1350]);
  assert.equal(resolveShareSize('post').id, 'post');
  assert.equal(resolveShareSize('square').id, 'post');
  assert.equal(resolveShareSize('nonsense').id, 'story');
});

test('fitPreview keeps aspect ratio inside the box', () => {
  assert.deepEqual(fitPreview(SHARE_SIZES.story, 300, 400), { width: 225, height: 400 });
  assert.deepEqual(fitPreview(SHARE_SIZES.post, 300, 400), { width: 300, height: 375 });
});

test('text formatting', () => {
  assert.equal(formatShareDuration(3909), '1:05:09');
  assert.equal(formatShareDuration(309), '5:09');
  assert.equal(formatShareDuration(0), '');
  assert.equal(formatSharePace('05:30 /km'), '5:30');
  assert.equal(formatSharePace('—'), '');
});

test('buildShareStats keeps only stats with values', () => {
  const stats = buildShareStats({ distanceKm: 10.234, timeSeconds: 3000, avgPace: '4:53 /km', avgHr: 0, elevationM: 0 });
  assert.deepEqual(stats.map((s) => s.id), ['distance', 'time', 'pace']);
  assert.equal(stats[0].value, '10.23');
});

test('elevationGain ignores noise below the threshold', () => {
  assert.equal(elevationGain([100, 100.4, 100.2, 105, 103, 110]), 12);
  assert.equal(elevationGain([]), 0);
});

test('projectRoute fits, centres and preserves aspect', () => {
  const pts = projectRoute([{ lat: 32, lon: 34 }, { lat: 32.01, lon: 34 }, { lat: 32.01, lon: 34.01 }], 400, 400, 20);
  assert.equal(pts.length, 3);
  for (const p of pts) { assert.ok(p.x >= 20 - 1e-6 && p.x <= 380 + 1e-6); assert.ok(p.y >= 20 - 1e-6 && p.y <= 380 + 1e-6); }
  assert.ok(pts[1].y < pts[0].y, 'north is up');
  assert.deepEqual(projectRoute([{ lat: 1, lon: 1 }], 100, 100), []);
});

test('projectSeries maps higher values higher on screen', () => {
  const pts = projectSeries([1, 3, 2], 100, 50, 0);
  assert.equal(pts[1].y, 0);
  assert.equal(pts[0].y, 50);
  assert.deepEqual(projectSeries([1], 10, 10), []);
});

test('coverRect covers the card, centres by default and clamps pan', () => {
  const r = coverRect(2000, 1000, 1080, 1920);
  assert.ok(r.h >= 1920 && r.w >= 1080);
  assert.ok(Math.abs(r.x + (r.w - 1080) / 2) < 1e-6);
  const edge = coverRect(2000, 1000, 1080, 1920, { zoom: 1, panX: 5, panY: 0 });
  assert.ok(edge.x + edge.w >= 1080 - 1e-6 && edge.x <= 1e-6);
});

test('mainSetOf drops warm-up and cool-down but keeps recoveries between reps', () => {
  const segs = [
    { kind: 'easy' as const, weight: 10 }, { kind: 'work' as const, weight: 5 }, { kind: 'recovery' as const, weight: 2 },
    { kind: 'work' as const, weight: 5 }, { kind: 'easy' as const, weight: 8 },
  ];
  assert.deepEqual(mainSetOf(segs).map((s) => s.kind), ['work', 'recovery', 'work']);
  assert.equal(mainSetOf([{ kind: 'easy' as const, weight: 1 }]).length, 1);
});

test('buildStructureBars spans the width with gaps and scales by weight', () => {
  const bars = buildStructureBars([{ kind: 'work', weight: 3 }, { kind: 'recovery', weight: 1 }], 1, 0.1);
  assert.equal(bars.length, 2);
  assert.ok(Math.abs(bars[1].x + bars[1].w - 1) < 1e-9);
  assert.ok(Math.abs(bars[0].w / bars[1].w - 3) < 1e-9);
  assert.ok(bars[0].h > bars[1].h);
  assert.deepEqual(buildStructureBars([{ kind: 'work', weight: 0 }]), []);
});

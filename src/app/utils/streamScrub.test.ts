import assert from 'node:assert/strict';
import test from 'node:test';
import { availableOverlayMetrics, buildOverlaySeries, buildScrubTrack, formatOverlayValue, overlayUnit, readoutAtX, scaleY } from './streamOverlay.ts';
import { computeGradeSeries } from './streamAnalysis.ts';

// 3 km at 5:00/km, a steady 4% climb after the first km.
const points = Array.from({ length: 301 }, (_, i) => {
  const d = i * 10;
  return { t: i * 3, d, pace: i % 17 === 0 ? 0 : 300, hr: 140 + Math.floor(i / 20), alt: d < 1000 ? 50 : 50 + (d - 1000) * 0.04 };
});

test('grade is an overlay metric symmetric around zero', () => {
  assert.ok(availableOverlayMetrics(points).includes('grade'));
  const grade = buildOverlaySeries(points, 'grade')!;
  assert.equal(grade.minY, -grade.maxY);
  assert.ok(grade.maxY >= 4);
  // Flat is the middle of the plot, a climb is above it.
  assert.equal(scaleY(grade, 0, 100), 50);
  const climb = grade.points.find((point) => point.x > 2)!;
  assert.ok(scaleY(grade, climb.y, 100) < 50);
  assert.equal(formatOverlayValue('grade', 4.04), '+4.0');
  assert.equal(formatOverlayValue('grade', -2), '−2.0');
  assert.equal(overlayUnit('grade'), '%');
});

test('grade is unavailable without altitude or distance', () => {
  assert.equal(buildOverlaySeries(points.map((p) => ({ ...p, alt: null })), 'grade'), null);
  assert.ok(!availableOverlayMetrics(points.map((p) => ({ ...p, d: null }))).includes('grade'));
});

test('the scrub readout carries time, distance, pace, HR, elevation and grade whatever chips are on', () => {
  const grades = computeGradeSeries(points);
  const track = buildScrubTrack(points, 'distance');
  const readout = readoutAtX(track, points, grades, 2)!;
  assert.equal(readout.index, 200);
  assert.equal(readout.timeSeconds, 600);
  assert.equal(readout.distanceMeters, 2000);
  assert.equal(readout.pace, 300);
  assert.equal(Math.round(readout.hr ?? 0), 150);
  assert.equal(Math.round(readout.elevation ?? 0), 90);
  assert.ok(Math.abs((readout.grade ?? 0) - 4) < 0.2);
});

test('standing samples (pace 0) do not poison the readout pace; time mode maps minutes to points', () => {
  const grades = computeGradeSeries(points);
  const readout = readoutAtX(buildScrubTrack(points, 'time'), points, grades, 17 * 3 / 60)!; // sample 17 has pace 0
  assert.equal(readout.index, 17);
  assert.equal(readout.pace, 300);
  assert.equal(readoutAtX({ xs: [], indexes: [] }, points, grades, 1), null);
});

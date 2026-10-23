import assert from 'node:assert/strict';
import test from 'node:test';
import {
  altitudeAtDistance,
  buildAltitudeProfile,
  computeGradeSeries,
  formatGrade,
  gradeBetween,
  lapBoundaries,
  lapGrades,
  movingTimeAtDistance,
  splitGrades,
  timeAtDistance,
} from './streamAnalysis.ts';

// 2 km: flat for 500 m, then a steady 5% climb for 1 km, then a 2% descent. 10 m spacing, 3 m/s.
function route() {
  const points = [];
  for (let i = 0; i <= 200; i += 1) {
    const d = i * 10;
    const alt = d <= 500 ? 100 : d <= 1500 ? 100 + (d - 500) * 0.05 : 150 - (d - 1500) * 0.02;
    points.push({ t: Math.round(d / 3), d, alt });
  }
  return points;
}

test('altitude profile skips standing and missing samples and interpolates by distance', () => {
  const profile = buildAltitudeProfile([
    { t: 0, d: 0, alt: 10 },
    { t: 1, d: 0, alt: 99 },
    { t: 2, d: 100, alt: null },
    { t: 3, d: 100, alt: 20 },
    { t: 4, d: 200, alt: 30 },
  ])!;
  assert.deepEqual(profile.d, [0, 100, 200]);
  assert.equal(altitudeAtDistance(profile, 50), 15);
  assert.equal(altitudeAtDistance(profile, 150), 25);
  assert.equal(altitudeAtDistance(profile, 230), 30); // small overshoot clamps to the end
  assert.equal(altitudeAtDistance(profile, 900), null);
  assert.equal(buildAltitudeProfile([{ t: 0, d: 0, alt: 1 }]), null);
  assert.equal(buildAltitudeProfile(null), null);
});

test('net grade between two distances is signed elevation change over distance', () => {
  const profile = buildAltitudeProfile(route());
  assert.equal(gradeBetween(profile, 0, 500), 0);
  assert.ok(Math.abs((gradeBetween(profile, 500, 1500) ?? 0) - 5) < 1e-9);
  assert.ok(Math.abs((gradeBetween(profile, 1500, 2000) ?? 0) + 2) < 1e-9);
  assert.equal(gradeBetween(profile, 100, 120), null); // too short to mean anything
  assert.equal(gradeBetween(null, 0, 1000), null);
  assert.equal(gradeBetween(profile, 5000, 6000), null);
});

test('grade is clamped against altitude spikes', () => {
  const profile = buildAltitudeProfile([{ t: 0, d: 0, alt: 0 }, { t: 1, d: 100, alt: 90 }]);
  assert.equal(gradeBetween(profile, 0, 100), 30);
});

test('grade series is smoothed, signed, and null without altitude', () => {
  const series = computeGradeSeries(route());
  assert.equal(series.length, 201);
  assert.ok(Math.abs(series[20] ?? 99) < 0.01, 'flat start');
  assert.ok(Math.abs((series[100] ?? 0) - 5) < 0.2, 'mid climb about +5%');
  assert.ok((series[180] ?? 0) < -1.5 && (series[180] ?? 0) > -2.5, 'descent is negative');
  assert.ok(series.every((value) => value === null || Math.abs(value) <= 30));
  assert.deepEqual(computeGradeSeries([{ t: 0, d: 0 }, { t: 1, d: 10 }]), [null, null]);
});

test('grade series ignores a single noisy altitude sample', () => {
  const noisy = route().map((point, i) => (i === 100 ? { ...point, alt: point.alt + 12 } : point));
  const series = computeGradeSeries(noisy);
  assert.ok(Math.abs((series[100] ?? 0) - 5) < 4, 'a 12 m spike must not read as a wall');
});

test('lap boundaries accumulate distance and interpolate the stream altitude', () => {
  const laps = [
    { lapIndex: 1, distanceKm: 1 },
    { lapIndex: 0, distanceKm: 0.5 },
    { lapIndex: 2, distanceKm: 0.5 },
  ];
  assert.deepEqual(lapBoundaries(laps), [
    { lapIndex: 0, startMeters: 0, endMeters: 500 },
    { lapIndex: 1, startMeters: 500, endMeters: 1500 },
    { lapIndex: 2, startMeters: 1500, endMeters: 2000 },
  ]);
  const grades = lapGrades(laps, buildAltitudeProfile(route()));
  assert.equal(grades.get(0), 0);
  assert.ok(Math.abs((grades.get(1) ?? 0) - 5) < 1e-9);
  assert.ok(Math.abs((grades.get(2) ?? 0) + 2) < 1e-9);
});

test('lap grades degrade to null without a stream or beyond its distance', () => {
  const laps = [{ lapIndex: 0, distanceKm: 1 }, { lapIndex: 1, distanceKm: 0 }];
  assert.equal(lapGrades(laps, null).get(0), null);
  assert.equal(lapGrades(laps, buildAltitudeProfile(route())).get(1), null); // zero-length lap
  const far = lapGrades([{ lapIndex: 0, distanceKm: 5 }, { lapIndex: 1, distanceKm: 1 }], buildAltitudeProfile(route()));
  assert.equal(far.get(1), null); // starts at 5 km on a 2 km stream
});

test('km splits take grade from cumulative split distance', () => {
  const grades = splitGrades([{ distanceMeters: 1000 }, { distanceMeters: 1000 }], buildAltitudeProfile(route()));
  // 0-1000 m: 100 -> 125 m. 1000-2000 m: 125 -> 140 m (climb to 1500, then a 2% descent).
  assert.ok(Math.abs((grades[0] ?? 0) - 2.5) < 1e-9);
  assert.ok(Math.abs((grades[1] ?? 0) - 1.5) < 1e-9);
});

test('grade is formatted signed with a real minus sign', () => {
  assert.equal(formatGrade(3.24), '+3.2%');
  assert.equal(formatGrade(-1.46), '−1.5%');
  assert.equal(formatGrade(0.02), '0.0%');
  assert.equal(formatGrade(-0.02, false), '0.0');
  assert.equal(formatGrade(null), '—');
});

test('stream time at a distance interpolates between samples', () => {
  const points = [{ t: 0, d: 0 }, { t: 100, d: 400 }, { t: 100, d: 400 }, { t: 300, d: 1000 }];
  assert.equal(timeAtDistance(points, 200), 50);
  assert.equal(timeAtDistance(points, 700), 200);
  assert.equal(timeAtDistance(points, 1050), 300);
  assert.equal(timeAtDistance(points, 5000), null);
  assert.equal(timeAtDistance([{ t: 0 }], 10), null);
});

test('moving time at a distance stops the clock during a pause, as the watch laps do', () => {
  // 4 s samples at 4 m/s, a 185 s stop at 600 m (auto-pause / waiting at a light), then running on to 1000 m.
  const points = [];
  for (let t = 0, d = 0; d <= 600; t += 4, d += 16) points.push({ t, d });
  const resume = points[points.length - 1].t + 185;
  for (let t = resume, d = points[points.length - 1].d; d <= 1100; t += 4, d += 16) points.push({ t, d });
  assert.equal(timeAtDistance(points, 1000)! - timeAtDistance(points, 0)!, 250 + 185);
  assert.equal(movingTimeAtDistance(points, 1000)! - movingTimeAtDistance(points, 0)!, 250);
  // A slow walk is still moving: 12 s for 8 m (0.67 m/s) counts.
  assert.equal(movingTimeAtDistance([{ t: 0, d: 0 }, { t: 12, d: 8 }], 8), 12);
  assert.equal(movingTimeAtDistance([{ t: 0 }], 10), null);
});

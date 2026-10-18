import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const charts = read('./WorkoutStreamCharts.tsx');
const section = read('./WorkoutStreamsSection.tsx');
const paceChart = read('./PaceByStepChart.tsx');

test('scrubbing is Garmin-grade: touch drag, crosshair, dots, keyboard, pinned readout, hint', () => {
  // Vertical page scroll still works; a horizontal press-and-drag scrubs and keeps following the finger.
  assert.match(charts, /touchAction: 'pan-y'/);
  assert.match(charts, /setPointerCapture/);
  assert.match(charts, /onPointerDown=\{handleDown\}/);
  assert.match(charts, /data-testid="stream-crosshair"/);
  assert.match(charts, /dots\.map/);
  assert.match(charts, /event\.key === 'Home' \|\| event\.key === 'End'/);
  assert.match(charts, /event\.key === 'Escape'/);
  // The readout sits above the plot (never under the finger) and lists every value.
  assert.match(charts, /<ScrubReadout readout=\{readout\} points=\{points\} metrics=\{available\} mode=\{mode\} \/>/);
  for (const key of ['time', 'distance', 'pace', 'hr', 'elevation', 'grade', 'cadence']) assert.ok(charts.includes(`key: '${key}'`), key);
  // Numbers exist only while scrubbing; idle, the same slot holds the one hint (no second note under the chart).
  assert.match(charts, /data-idle="true"/);
  assert.equal((charts.match(/Touch or hover the chart to see values and the point on the map/g) ?? []).length, 1);
  assert.doesNotMatch(charts, /stream-scrub-hint|Drag across the chart/);
  // The map marker stays in sync through the raw stream index.
  assert.match(charts, /onScrub\(readoutAtX\(track, points, grades, x\)\?\.index \?\? null\)/);
  assert.match(section, /onScrub=\{setScrubIndex\}/);
});

test('the chart has a Grade % metric and a Plan chip that only exists with a plan', () => {
  assert.match(charts, /grade: tk\('Grade %'\)/);
  assert.match(charts, /bands\.length > 0 \? \(/);
  assert.match(charts, /data-testid="stream-chip-plan"/);
  assert.match(charts, /<PlanLayer bands=\{bands\}/);
  assert.match(charts, /strokeDasharray="4 3"/);
  assert.match(charts, /bandLabelDetail\(width\)/);
});

test('km splits show an average grade column next to the climb', () => {
  assert.match(section, /splitGrades\(stream\.splits, buildAltitudeProfile\(stream\.points\)\)/);
  assert.match(section, /t\('Grade %'\)/);
  assert.match(section, /t\('Climb \(m\)'\)/);
  assert.match(section, /data-testid="km-split-grade"/);
});

test('pace-by-step labels the planned pace above each dashed band and thins them on narrow columns', () => {
  assert.match(paceChart, /data-testid=\{`pace-chart-label-\$\{bar\.key\}`\}/);
  assert.match(paceChart, /labelEvery\(columnWidth \+ gap, SINGLE_LABEL_WIDTH\)/);
  assert.match(paceChart, /labelMode === 'range' \? planned : plannedMidText\(bar\)/);
  // Tap, hover and focus all show that step's planned vs actual pace and heart rate.
  assert.match(paceChart, /onClick=\{\(\) => setSelected\(bar\.key\)\}/);
  assert.match(paceChart, /onMouseEnter=/);
  assert.match(paceChart, /onFocus=/);
  assert.match(paceChart, /data-testid="pace-chart-detail"/);
  assert.match(paceChart, /t\('Avg HR'\)/);
});

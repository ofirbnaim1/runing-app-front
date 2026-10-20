import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const card = read('./WorkoutRouteData.tsx');
const section = read('./WorkoutStreamsSection.tsx');
const paceChart = read('./PaceByStepChart.tsx');
const glass = read('../../../styles/glass.css');

test('the strips follow a finger or a mouse: touch drag, crosshair, dots, keyboard, readout, one hint', () => {
  // Vertical page scroll still works; a horizontal press-and-drag keeps following the finger.
  assert.match(card, /touchAction: 'pan-y'/);
  assert.match(card, /setPointerCapture/);
  assert.match(card, /onPointerDown=\{handleDown\}/);
  assert.match(card, /data-testid="route-data-crosshair"/);
  assert.match(card, /<circle cx=\{crossPx\} cy=\{stripY\(series, dotValue, inner\)\}/);
  assert.match(card, /event\.key === 'Home' \|\| event\.key === 'End'/);
  assert.match(card, /event\.key === 'Escape'/);
  // A mouse follows on hover; touch and pen only while pressed.
  assert.match(card, /if \(event\.pointerType !== 'mouse' && drag\?\.pointerId !== event\.pointerId\) return;/);
  // The readout sits above the strips (never under the finger): where on the run, and the segment it falls in.
  assert.match(card, /<PointReadout\s+points=\{points\}\s+index=\{shownPoint\}/);
  assert.match(card, /segment=\{segmentAt\(planSegs, shownPoint\) \?\? segmentAt\(kmSegs, shownPoint\)\}/);
  // Every strip carries its own value; elevation adds the grade at the point.
  assert.match(card, /grade: metric === 'elevation' \? formatGrade\(grades\[point\] \?\? null\) : null/);
  // Idle, the one hint holds the slot; it also describes the strips for screen readers.
  assert.equal((card.match(/Drag across the charts to see values and the point on the map/g) ?? []).length, 1);
  assert.match(card, /aria-describedby=\{hintId\}/);
  // The map follows through raw stream indexes: the point, the selected stretch and the zoom.
  assert.match(card, /const view: RouteDataView = \{ scrubIndex: shownPoint, range: shownSelection, focus: zoom \};/);
  assert.match(section, /<WorkoutRouteMap samples=\{samples\} scrubIndex=\{view\.scrubIndex\} range=\{view\.range\} focus=\{view\.focus\} \/>/);
});

test('a stretch can be marked like a Grafana range, summarised and zoomed end to end', () => {
  // A press that travels marks a stretch; a tap selects the planned step (or the km) under it.
  assert.match(card, /DRAG_THRESHOLD_PX = 6/);
  assert.match(card, /setSelection\(normalizeRange\(drag\.anchor, index\)\)/);
  assert.match(card, /const segment = segmentAt\(planSegs, drag\.anchor\) \?\? segmentAt\(kmSegs, drag\.anchor\);/);
  // Arrow keys walk the steps (or the kilometres); Escape clears.
  assert.match(card, /stepSegment\(segments, selection, step as 1 \| -1\)/);
  // The summary names the step when the stretch is one, and lists distance, time, moving pace, HR, cadence and climb.
  assert.match(card, /matchSegment\(planSegs, shownSelection\) \?\? matchSegment\(kmSegs, shownSelection\)/);
  for (const key of ['distance', 'time', 'pace', 'hr', 'cadence', 'climb']) assert.ok(card.includes(`key: '${key}'`), key);
  assert.match(card, /data-testid="route-data-summary"/);
  // On a phone the pace label wraps; its value still lines up with the rest of the row.
  assert.match(glass, /\.g-rd-grid > div \{ display: flex; flex-direction: column; justify-content: space-between;/);
  // Zoom fills the strips (and the map) with the stretch; "Whole run" and a double click undo it.
  assert.match(card, /onZoom=\{\(\) => setZoom\(shownSelection\)\}/);
  assert.match(card, /zoomed=\{sameRange\(zoom, shownSelection\)\}/);
  assert.match(card, /data-testid="route-data-unzoom"/);
  assert.match(card, /onDoubleClick=\{\(\) => setZoom\(null\)\}/);
  assert.match(card, /const domain = useMemo\(\(\) => trackDomain\(track, zoom\), \[track, zoom\]\);/);
  // Both tools and both actions have Hebrew names, and the small pills keep a 44px touch target.
  assert.match(card, /className="g-seg-mini"\s+ariaLabel=\{t\('Chart tool'\)\}/);
  assert.match(glass, /\.g-seg-mini \.g-seg-option::after \{ content: ''; position: absolute; inset: -8px 0; \}/);
  assert.match(card, /aria-label=\{t\('Clear selection'\)\}/);
  assert.match(card, /aria-label=\{t\('Clear point'\)\}/);
});

test('the planned work reps stay as bands behind every strip', () => {
  assert.match(card, /placePlanBands\(plan, mode, points\)\.filter\(\(band\) => band\.kind === 'work'\)/);
  assert.match(card, /fill="var\(--g-planned\)" fillOpacity=\{0\.13\} data-testid="route-data-plan-band"/);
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

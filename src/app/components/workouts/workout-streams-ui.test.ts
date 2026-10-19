import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the map is lazy-loaded MapLibre with OSM + terrain, no key, and a safe fallback', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  const map = read('./WorkoutRouteMap.tsx');
  const charts = read('./WorkoutStreamCharts.tsx');
  assert.ok(section.includes("lazy(() => import('./WorkoutRouteMap'))"), "missing: lazy(() => import('./WorkoutRouteMap'))");
  assert.doesNotMatch(section, /from 'maplibre-gl'|leaflet/i);
  assert.doesNotMatch(map, /leaflet/i);
  assert.ok(map.includes("from 'maplibre-gl'"), "missing: from 'maplibre-gl'");
  assert.ok(map.includes("https://tile.openstreetmap.org/{z}/{x}/{y}.png"), "missing: https://tile.openstreetmap.org/{z}/{x}/{y}.png");
  assert.ok(map.includes("openstreetmap.org/copyright"), "missing: openstreetmap.org/copyright");
  assert.ok(map.includes("elevation-tiles-prod/terrarium"), "missing: elevation-tiles-prod/terrarium");
  assert.ok(map.includes("encoding: 'terrarium'"), "missing: encoding: 'terrarium'");
  assert.ok(map.includes("Mapzen/AWS Open Data"), "missing: Mapzen/AWS Open Data");
  assert.ok(map.includes("setTerrain({ source: 'terrain-dem'"), "missing: setTerrain({ source: 'terrain-dem'");
  assert.ok(map.includes("type: 'hillshade'"), "missing: type: 'hillshade'");
  assert.ok(map.includes("lineMetrics: true"), "missing: lineMetrics: true");
  assert.ok(map.includes("line-gradient"), "missing: line-gradient");
  assert.ok(map.includes("cooperativeGestures: true"), "missing: cooperativeGestures: true");
  assert.ok(map.includes("NavigationControl({ visualizePitch: true"), "missing: NavigationControl({ visualizePitch: true");
  assert.ok(map.includes("FullscreenControl"), "missing: FullscreenControl");
  assert.ok(map.includes("MapFallback"), "missing: MapFallback");
  assert.ok(map.includes("dir=\"ltr\""), "missing: dir=\"ltr\"");
  assert.doesNotMatch(map, /apikey|access_token|api_key/i);
});

test('the chart scrub drives the map marker through the section', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  const charts = read('./WorkoutStreamCharts.tsx');
  assert.ok(section.includes("onScrub={setScrubIndex}"), "missing: onScrub={setScrubIndex}");
  assert.ok(section.includes("scrubIndex={scrubIndex}"), "missing: scrubIndex={scrubIndex}");
  assert.ok(charts.includes("onScrub"), "missing: onScrub");
  assert.ok(charts.includes("OVERLAY_STORAGE_KEY"), "missing: OVERLAY_STORAGE_KEY");
  assert.ok(charts.includes("stream-elevation-area"), "missing: stream-elevation-area");
  assert.ok(charts.includes("aria-pressed={on}"), "missing: aria-pressed={on}");
  assert.ok(charts.includes("localStorage"), "missing: localStorage");
});

test('the streams endpoint and weekly zones are wired', () => {
  const api = read('../../api/runcompare.ts');
  assert.match(api, /\/api\/workouts\/\$\{encodeURIComponent\(activityId\)\}\/streams/);
  assert.match(api, /\/api\/athlete\/weekly-summary/);
  assert.match(read('../../utils/progressPeriods.ts'), /zoneSplit\(run\.hrZoneSeconds\)/);
  assert.match(read('../../screens/WorkoutDetails.tsx'), /<WorkoutStreamsSection /);
});

test('the section shows loading, error with retry and empty states', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  assert.match(section, /GlassLoadingState/);
  assert.match(section, /Try again/);
  assert.match(section, /No GPS route for this run/);
  assert.match(section, /No route or charts for this run/);
});

test('the stream chart reads cleanly: values only in the readout, five distinct hues, touch capture released', () => {
  const charts = read('./WorkoutStreamCharts.tsx');
  const section = read('./WorkoutStreamsSection.tsx');
  // The legend chips carry a colour tint, not numbers; the readout bar carries every value, cadence included.
  assert.ok(charts.includes('chipTint(COLORS[metric])'), 'missing: chipTint on the active chip');
  assert.doesNotMatch(charts, /\{ltr\(rangeText\(entry\)\)\}/);
  assert.ok(charts.includes("key: 'cadence', label: t('Cadence')"), 'missing: cadence readout cell');
  assert.doesNotMatch(charts, /Pace axis is inverted/);
  // One hue per metric: orchid, coral, sand, mint, sky.
  const colours = /COLORS: Record<OverlayMetric, string> = \{ pace: '([^']+)', hr: '([^']+)', elevation: '([^']+)', grade: '([^']+)', cadence: '([^']+)' \}/.exec(charts);
  assert.ok(colours, 'missing: COLORS table');
  assert.equal(new Set(colours.slice(1)).size, 5, 'two metrics share a colour');
  // A lifted finger, a browser-initiated cancel or a lost capture releases the drag so the next touch scrubs again;
  // switching a metric or the x axis drops the scrub and releases any held pointer, so the chart never sticks.
  assert.ok(charts.includes('onPointerUp={handleUp}'), 'missing: onPointerUp');
  assert.ok(charts.includes('onPointerCancel={handleUp}'), 'missing: onPointerCancel');
  assert.ok(charts.includes('onLostPointerCapture={handleUp}'), 'missing: onLostPointerCapture');
  assert.ok(charts.includes('releasePointerCapture'), 'missing: releasePointerCapture');
  assert.match(charts, /releaseDrag\(\);\s*emit\(null\);\s*setStored\(next\)/);
  assert.match(charts, /releaseDrag\(\);\s*emit\(null\);\s*setMode\(next\)/);
  // The distance axis stays left to right inside the right-to-left page.
  assert.match(charts, /<div ref=\{boxRef\} dir="ltr"/);
  // The chart falls back to the default selection instead of disappearing.
  assert.ok(charts.includes('build(resolveSelection(null, available))'), 'missing: selection fallback');
  // Splits: every column starts at the same edge (text-align: start, tabular digits); zones carry their bpm range per row.
  assert.ok(section.includes('<th className={th}>{t(\'Pace\')}</th>'), 'missing: start-aligned pace header');
  assert.ok(section.includes("const th = 'py-2 pe-2 text-start align-bottom';"), 'missing: start-aligned header class');
  assert.ok(section.includes('text-start tabular-nums'), 'missing: tabular start-aligned cells');
  assert.doesNotMatch(section, /text-end/);
  assert.ok(section.includes('ranges={[1, 2, 3, 4, 5].map((zone) => formatZoneRange(stream, zone))}'), 'missing: zone ranges on the legend');
});

test('a progression run keeps every km split and adds a summary row against the target', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  assert.ok(section.includes('buildProgressionSummary(stream.splits, plan)'));
  assert.ok(section.includes('data-testid="progression-summary-row"'));
  assert.ok(section.includes('visibleRows.map('), 'km split rows are rendered (first five, then all)');
  assert.ok(section.includes('SPLIT_PREVIEW_ROWS = 5'), 'five rows before "Show all"');
});

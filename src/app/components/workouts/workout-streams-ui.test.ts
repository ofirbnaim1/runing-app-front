import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the run page has no route map, for the athlete or the coach (owner 2026-12-22)', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  const card = read('./WorkoutRouteData.tsx');
  assert.doesNotMatch(section + card, /WorkoutRouteMap|renderMap|g-activity-map|maplibre/i);
  assert.ok(card.includes("t('Run data')") && !card.includes("t('Route and data')"), 'missing: the "Run data" heading');
});

test('the summary card map: lazy, zoom and legend only, Garmin pace colours (owner 2026-12-22)', () => {
  const page = read('../../screens/WorkoutDetails.tsx');
  const map = read('./RunRouteMap.tsx');
  const overlay = read('../../utils/streamOverlay.ts');
  assert.ok(page.includes("lazy(() => import('../components/workouts/RunRouteMap'))"), 'missing: the lazy map');
  assert.match(page, /map=\{routeSamples\.length >= 2 \?/);
  assert.ok(map.includes('NavigationControl({ showCompass: false, showZoom: true })'), 'missing: zoom only');
  assert.doesNotMatch(map, /FullscreenControl|setTerrain|hillshade|pitch: \d|line-blur/);
  assert.ok(map.includes('dragRotate: false') && map.includes('cooperativeGestures: true'), 'missing: flat map, page scroll kept');
  assert.ok(map.includes("t('Slow')") && map.includes("t('Fast')"), 'missing: the legend');
  // Blue (slow) -> green -> yellow -> orange -> red (fast), like Garmin Connect; plain colours, no glow.
  assert.ok(overlay.includes("export const PACE_RAMP = ['#2f6fd6', '#3aa655', '#f2cc2e', '#f28a1e', '#d93a2b'];"), 'missing: the Garmin ramp');
});

test('the compare map style: free keyless vector tiles, relief, no key', () => {
  const style = read('./routeMapStyle.ts');
  // Base map: OpenFreeMap vector tiles (free, keyless), no raster OSM tiles, no shops or house numbers.
  assert.ok(style.includes('https://tiles.openfreemap.org/planet'), 'missing: OpenFreeMap vector tiles');
  assert.ok(style.includes('openstreetmap.org/copyright') && style.includes('openmaptiles.org'), 'missing: attribution');
  assert.doesNotMatch(style, /tile\.openstreetmap\.org|'poi'|housenumber/);
  assert.ok(style.includes("land: '#17151d'"), 'missing: the dark lilac-charcoal land colour');
  assert.ok(style.includes('mapbox-gl-rtl-text@0.3.0'), 'missing: RTL shaping for Hebrew labels');
  // Relief: hillshade + 3D terrain on a toggle; hilly runs open in it.
  assert.ok(style.includes('elevation-tiles-prod/terrarium'), 'missing: elevation-tiles-prod/terrarium');
  assert.ok(style.includes("encoding: 'terrarium'"), "missing: encoding: 'terrarium'");
  assert.ok(style.includes('Mapzen/AWS Open Data'), 'missing: Mapzen/AWS Open Data');
  assert.ok(style.includes("type: 'hillshade'") && style.includes("layout: { visibility: 'none' }"), 'missing: hidden hillshade');
  assert.doesNotMatch(style, /apikey|access_token|api_key/i);
});

test('the strips sit in the section, for the athlete and the coach alike', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  const card = read('./WorkoutRouteData.tsx');
  assert.ok(section.includes('<WorkoutRouteData'), 'missing: the run-data card');
  assert.doesNotMatch(section, /hideAnalysis|WorkoutStreamCharts|setScrubIndex/);
  assert.ok(card.includes('id="stream-chart-heading"'), 'missing: the card heading the section is labelled by');
  assert.ok(card.includes("fill={COLORS.elevation} fillOpacity={0.16}"), 'missing: the elevation area');
});

test('the streams endpoint and weekly zones are wired', () => {
  const api = read('../../api/runcompare.ts');
  assert.match(api, /\/api\/workouts\/\$\{encodeURIComponent\(activityId\)\}\/streams/);
  assert.match(read('../../utils/progressPeriods.ts'), /zoneSplit\(run\.hrZoneSeconds\)/);
  assert.match(read('../../screens/WorkoutDetails.tsx'), /<WorkoutStreamsSection /);
});

test('the section shows loading, error with retry and empty states', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  assert.match(section, /GlassLoadingState/);
  assert.match(section, /Try again/);
  assert.match(section, /No route or charts for this run/);
});

test('the strips read cleanly: four distinct milky hues, touch capture released, a left-to-right axis', () => {
  const card = read('./WorkoutRouteData.tsx');
  const section = read('./WorkoutStreamsSection.tsx');
  // Values sit beside each strip name; there is no axis note to read.
  assert.doesNotMatch(card, /Pace axis is inverted|faster is higher/i);
  assert.ok(card.includes("cadence: tk('Cadence')"), 'missing: cadence strip');
  // One hue per metric: orchid, coral, sand, sky; grade is mint.
  const colours = /COLORS: Record<StripMetric \| 'grade', string> = \{ pace: '([^']+)', hr: '([^']+)', elevation: '([^']+)', cadence: '([^']+)', grade: '([^']+)' \}/.exec(card);
  assert.ok(colours, 'missing: COLORS table');
  assert.equal(new Set(colours.slice(1)).size, 5, 'two metrics share a colour');
  // A lifted finger, a browser-initiated cancel or a lost capture releases the drag so the next touch works again;
  // switching the tool or the x axis releases any held pointer, so the strips never stick.
  assert.ok(card.includes('onPointerUp={handleUp}'), 'missing: onPointerUp');
  assert.ok(card.includes('onPointerCancel={handleCancel}'), 'missing: onPointerCancel');
  assert.ok(card.includes('onLostPointerCapture={handleCancel}'), 'missing: onLostPointerCapture');
  assert.ok(card.includes('releasePointerCapture'), 'missing: releasePointerCapture');
  assert.match(card, /releaseDrag\(\);\s*setMode\(next\)/);
  assert.match(card, /releaseDrag\(\);\s*setTool\(next\)/);
  // The data strips run left to right like the watch: the run starts at the left edge, nothing is mirrored.
  assert.match(card, /ref=\{hostRef\}\s+dir="ltr"/);
  assert.ok(!card.includes('matrix(-1 0 0 1'), 'strips must not be mirrored');
  // The value column sits at the left; the run starts right after it.
  assert.ok(card.includes('(clientX - rect.left - gutter) / inner'), 'missing: left-to-right pointer');
  // A run without stream samples says so instead of drawing empty strips.
  assert.ok(card.includes("t('No pace, heart-rate or elevation samples for this run.')"), 'missing: empty strips message');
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

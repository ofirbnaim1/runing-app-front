import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the map is lazy-loaded MapLibre, milky-night vector tiles + relief, no key, and a safe fallback', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  const map = read('./WorkoutRouteMap.tsx');
  const style = read('./routeMapStyle.ts');
  assert.ok(section.includes("lazy(() => import('./WorkoutRouteMap'))"), "missing: lazy(() => import('./WorkoutRouteMap'))");
  assert.doesNotMatch(section, /from 'maplibre-gl'|leaflet/i);
  assert.doesNotMatch(map, /leaflet/i);
  assert.ok(map.includes("from 'maplibre-gl'"), "missing: from 'maplibre-gl'");
  // Base map: OpenFreeMap vector tiles (free, keyless), no raster OSM tiles, no shops or house numbers.
  assert.ok(style.includes('https://tiles.openfreemap.org/planet'), 'missing: OpenFreeMap vector tiles');
  assert.ok(style.includes('openstreetmap.org/copyright') && style.includes('openmaptiles.org'), 'missing: attribution');
  assert.doesNotMatch(style + map, /tile\.openstreetmap\.org|'poi'|housenumber/);
  assert.ok(style.includes("land: '#17151d'"), 'missing: the dark lilac-charcoal land colour');
  assert.ok(style.includes('mapbox-gl-rtl-text@0.3.0') && map.includes('setRTLTextPlugin('), 'missing: RTL shaping for Hebrew labels');
  // Relief: hillshade + 3D terrain on a toggle; hilly runs open in it.
  assert.ok(style.includes('elevation-tiles-prod/terrarium'), 'missing: elevation-tiles-prod/terrarium');
  assert.ok(style.includes("encoding: 'terrarium'"), "missing: encoding: 'terrarium'");
  assert.ok(style.includes('Mapzen/AWS Open Data'), 'missing: Mapzen/AWS Open Data');
  assert.ok(style.includes("type: 'hillshade'") && style.includes("layout: { visibility: 'none' }"), 'missing: hidden hillshade');
  assert.ok(map.includes("source: 'terrain-dem', exaggeration"), 'missing: 3D terrain in relief');
  assert.ok(map.includes('climbPerKm(samples) >= HILLY_CLIMB_PER_KM'), 'missing: hilly runs open in relief');
  assert.ok(map.includes("t('Show terrain relief')") && map.includes("'aria-pressed'"), 'missing: relief toggle');
  // The route is coloured by pace with a legend; the run so far, the selected stretch and its ends are drawn over it.
  assert.ok(map.includes('lineMetrics: true') && map.includes("'line-gradient': gradient"), 'missing: pace gradient');
  assert.ok(map.includes('g-map-legend') && map.includes("t('Slow')") && map.includes("t('Fast')"), 'missing: pace legend');
  assert.ok(map.includes("const PROGRESS_SOURCE = 'route-progress'"), "missing: progress line");
  assert.ok(map.includes("const RANGE_SOURCE = 'route-range'"), "missing: range line");
  assert.ok(map.includes("t('Segment start')") && map.includes("t('Segment end')"), "missing: range end markers");
  // A zoom fits the map to the stretch and back to the whole route, keeping the current tilt.
  assert.match(map, /fitBounds\(/);
  assert.ok(map.includes("cooperativeGestures: true"), "missing: cooperativeGestures: true");
  assert.ok(map.includes("NavigationControl({ visualizePitch: true"), "missing: NavigationControl({ visualizePitch: true");
  assert.ok(map.includes("FullscreenControl"), "missing: FullscreenControl");
  assert.ok(map.includes("MapFallback"), "missing: MapFallback");
  assert.ok(map.includes("dir=\"ltr\""), "missing: dir=\"ltr\"");
  assert.doesNotMatch(map + style, /apikey|access_token|api_key/i);
});

test('the strips drive the map through the section, for the athlete and the coach alike', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  const card = read('./WorkoutRouteData.tsx');
  assert.ok(section.includes('<WorkoutRouteData'), 'missing: the route-and-data card');
  assert.ok(section.includes('renderMap={(view) =>'), 'missing: the map render slot');
  assert.doesNotMatch(section, /hideAnalysis|WorkoutStreamCharts|setScrubIndex/);
  assert.ok(card.includes('{map}'), 'missing: the map inside the card');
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
  assert.match(section, /No GPS route for this run/);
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

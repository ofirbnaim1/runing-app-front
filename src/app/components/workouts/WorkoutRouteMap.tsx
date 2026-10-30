import { t } from '../../i18n/i18n.ts';
import maplibregl, { type GeoJSONSource, type IControl, type Map as MlMap, type Marker as MlMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildLineGradient,
  climbPerKm,
  formatOverlayValue,
  HILLY_CLIMB_PER_KM,
  mainBearing,
  PACE_RAMP,
  routeBounds,
  routeLegend,
  ROUTE_PLAIN_COLOR,
  sampleForPointIndex,
  type RouteSample,
} from '../../utils/streamOverlay';
import type { IndexRange } from '../../utils/streamStrips';
import { buildRouteMapStyle, HILLSHADE_LAYER, RTL_TEXT_PLUGIN } from './routeMapStyle';

// B11/W5: route map. This module (and MapLibre GL with it) is loaded lazily from WorkoutStreamsSection,
// so it stays out of the main bundle. The base map is the "milky night" vector style (routeMapStyle.ts);
// the route is coloured by pace, and a relief button adds hillshade and 3D terrain (hilly runs open in it).
const EXAGGERATION = 1.5;
const PITCH_3D = 60;
const ROUTE_SOURCE = 'route';
const ROUTE_LINE = 'route-line';
// The stretch up to the chart point and the selected range are drawn over the route.
const PROGRESS_SOURCE = 'route-progress';
const PROGRESS_LINE = 'route-progress-line';
const PROGRESS_COLOR = '#f6f3fa';
const RANGE_SOURCE = 'route-range';
const RANGE_LINE = 'route-range-line';
const RANGE_COLOR = '#e3a0ff';
const FIT_PADDING = 44;

function ensureRtlTextPlugin() {
  try {
    if (maplibregl.getRTLTextPluginStatus() === 'unavailable') void maplibregl.setRTLTextPlugin(RTL_TEXT_PLUGIN, true).catch(() => {});
  } catch {
    /* labels in Hebrew are a nicety; the route map works without them */
  }
}

/** Start / finish: a dark dot ringed in colour. The chart point is a solid white dot. */
function markerElement(color: string, label: string, size = 16, ring = false): HTMLDivElement {
  const element = document.createElement('div');
  element.style.cssText = ring
    ? `width:${size}px;height:${size}px;border-radius:999px;background:#14121a;border:3px solid ${color};box-shadow:0 1px 6px rgba(0,0,0,.5);`
    : `width:${size}px;height:${size}px;border-radius:999px;background:${color};border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.5);`;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  return element;
}

const MOUNTAIN_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 19 9.5 8l4 6.5L16 11l5 8Z"/><path d="m8 10.6 1.5 1.2 1.6-1.1"/></svg>';

/** Relief toggle styled like the MapLibre control group; lit while relief (hillshade + 3D terrain) is on. */
class ReliefToggleControl implements IControl {
  private container: HTMLDivElement | null = null;
  private button: HTMLButtonElement | null = null;
  constructor(private readonly onClick: () => void, private on: boolean) {}
  onAdd(): HTMLElement {
    const container = document.createElement('div');
    container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'g-map-relief';
    button.innerHTML = MOUNTAIN_ICON;
    button.addEventListener('click', this.onClick);
    container.appendChild(button);
    this.container = container;
    this.button = button;
    this.setState(this.on);
    return container;
  }
  onRemove(): void {
    this.container?.remove();
    this.container = null;
    this.button = null;
  }
  setState(on: boolean): void {
    this.on = on;
    if (!this.button) return;
    const label = on ? t('Hide terrain relief') : t('Show terrain relief');
    this.button.title = label;
    this.button.setAttribute('aria-label', label);
    this.button.setAttribute('aria-pressed', String(on));
  }
}

/** Range ends: a dark dot ringed in the selection colour. */
function rangeEndElement(label: string): HTMLDivElement {
  const element = document.createElement('div');
  element.style.cssText = `width:13px;height:13px;border-radius:999px;background:#14121a;border:3px solid ${RANGE_COLOR};box-shadow:0 1px 6px rgba(0,0,0,.5);`;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  return element;
}

type LineData = GeoJSON.Feature<GeoJSON.LineString> | GeoJSON.FeatureCollection;
const EMPTY_LINE: LineData = { type: 'FeatureCollection', features: [] };

/** The route between two stream indexes (inclusive); empty when fewer than two GPS samples fall inside. */
function lineBetween(samples: ReadonlyArray<RouteSample>, start: number, end: number): LineData {
  const inside = samples.filter((sample) => sample.index >= start && sample.index <= end);
  if (inside.length < 2) return EMPTY_LINE;
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: inside.map((sample) => [sample.lon, sample.lat]) } };
}

function setLine(map: MlMap, source: string, data: LineData) {
  (map.getSource(source) as GeoJSONSource | undefined)?.setData(data);
}

function MapFallback() {
  return (
    <div className="g-route-map flex items-center justify-center p-4 text-center" dir="ltr" data-testid="workout-route-map-fallback" role="status">
      <p className="g-small g-muted m-0" dir="auto">{t('The interactive map is not available on this device. Your route is still saved with the run.')}</p>
    </div>
  );
}

/**
 * `scrubIndex`: the chart point (white marker, route drawn up to it). `range`: the selected stretch (highlighted,
 * the rest dimmed). `focus`: the zoomed stretch; the camera fits it, and the whole route again when it clears.
 */
export default function WorkoutRouteMap({ samples, scrubIndex = null, range = null, focus = null }: { samples: RouteSample[]; scrubIndex?: number | null; range?: IndexRange | null; focus?: IndexRange | null }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  const scrubMarkerRef = useRef<MlMarker | null>(null);
  const rangeMarkersRef = useRef<MlMarker[]>([]);
  const loadedRef = useRef(false);
  const fittedRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const paceLegend = useMemo(() => (buildLineGradient(samples, 'pace') ? routeLegend(samples, 'pace') : null), [samples]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || samples.length < 2) return;
    let disposed = false;
    loadedRef.current = false;
    // Hilly runs open in relief; flat ones on the plain night map, north up.
    let relief = climbPerKm(samples) >= HILLY_CLIMB_PER_KM;
    let map: MlMap;
    try {
      ensureRtlTextPlugin();
      const bearing = relief ? mainBearing(samples) : 0;
      const pitch = relief ? PITCH_3D : 0;
      map = new maplibregl.Map({
        container,
        style: buildRouteMapStyle(),
        bounds: routeBounds(samples),
        fitBoundsOptions: { padding: FIT_PADDING, pitch, bearing, maxZoom: 17 },
        pitch,
        bearing,
        maxPitch: 80,
        cooperativeGestures: true,
        // Added below, bottom-left.
        attributionControl: false,
        // Screenshots (the coach's capture and the athlete's "cards from the screen") read the map pixels back.
        canvasContextAttributes: { preserveDrawingBuffer: true },
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': t('Use Ctrl + scroll to zoom the map'),
          'CooperativeGesturesHandler.MacHelpText': t('Use ⌘ + scroll to zoom the map'),
          'CooperativeGesturesHandler.MobileHelpText': t('Use two fingers to move the map'),
          'NavigationControl.ZoomIn': t('Zoom in'),
          'NavigationControl.ZoomOut': t('Zoom out'),
          'NavigationControl.ResetBearing': t('Reset bearing to north'),
          'FullscreenControl.Enter': t('Enter fullscreen'),
          'FullscreenControl.Exit': t('Exit fullscreen'),
        },
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;

    const applyRelief = (animate: boolean) => {
      try {
        map.setTerrain(relief ? { source: 'terrain-dem', exaggeration: EXAGGERATION } : null);
      } catch {
        /* terrain is a nicety; the flat map still works */
      }
      map.setLayoutProperty(HILLSHADE_LAYER, 'visibility', relief ? 'visible' : 'none');
      if (animate) map.easeTo({ pitch: relief ? PITCH_3D : 0, bearing: relief ? mainBearing(samples) : 0, duration: 700 });
    };
    const toggle = new ReliefToggleControl(() => {
      relief = !relief;
      if (loadedRef.current) applyRelief(true);
      toggle.setState(relief);
    }, relief);
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true, showZoom: true }), 'top-right');
    // A phone map is ~200px tall: zoom+compass alone on the right, and relief over fullscreen over the (i) bottom-left,
    // so no stack runs into another (QA 2026-10-30). Bottom corners stack the last-added control on top.
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    map.addControl(new maplibregl.FullscreenControl({ container: container.parentElement ?? container }), 'bottom-left');
    map.addControl(toggle, 'bottom-left');

    // The compact attribution opens itself whenever the source credits change, covering a fifth of a phone-sized map.
    // Start it collapsed; the (i) button still opens it.
    const collapseAttribution = () => {
      container.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show');
    };
    map.once('idle', collapseAttribution);

    map.on('load', () => {
      if (disposed) return;
      loadedRef.current = true;
      collapseAttribution();
      applyRelief(false);
      const gradient = buildLineGradient(samples, 'pace');
      map.addSource(ROUTE_SOURCE, {
        type: 'geojson',
        lineMetrics: true,
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: samples.map((s) => [s.lon, s.lat]) } },
      });
      // A soft lilac glow under the route, then a dark casing, then the route coloured by pace.
      map.addLayer({
        id: `${ROUTE_LINE}-glow`,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': RANGE_COLOR, 'line-width': 14, 'line-blur': 8, 'line-opacity': 0.32 },
      });
      map.addLayer({
        id: `${ROUTE_LINE}-casing`,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0d0b12', 'line-width': 8, 'line-opacity': 0.55 },
      });
      map.addLayer({
        id: ROUTE_LINE,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: gradient
          ? { 'line-gradient': gradient as never, 'line-width': 5, 'line-opacity': 0.98 }
          : { 'line-color': ROUTE_PLAIN_COLOR, 'line-width': 5, 'line-opacity': 0.98 },
      });
      map.addSource(PROGRESS_SOURCE, { type: 'geojson', data: EMPTY_LINE });
      map.addLayer({
        id: PROGRESS_LINE,
        type: 'line',
        source: PROGRESS_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        // Thin, so the pace colours stay readable under the run so far.
        paint: { 'line-color': PROGRESS_COLOR, 'line-width': 2.5, 'line-opacity': 0.9 },
      });
      map.addSource(RANGE_SOURCE, { type: 'geojson', data: EMPTY_LINE });
      map.addLayer({
        id: `${RANGE_LINE}-casing`,
        type: 'line',
        source: RANGE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0d0b12', 'line-width': 10, 'line-opacity': 0.6 },
      });
      map.addLayer({
        id: RANGE_LINE,
        type: 'line',
        source: RANGE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': RANGE_COLOR, 'line-width': 6.5 },
      });
      const first = samples[0];
      const last = samples[samples.length - 1];
      new maplibregl.Marker({ element: markerElement('#9fe3c4', t('Start'), 16, true) }).setLngLat([first.lon, first.lat]).addTo(map);
      new maplibregl.Marker({ element: markerElement('#f6f3fa', t('Finish'), 16, true) }).setLngLat([last.lon, last.lat]).addTo(map);
      scrubMarkerRef.current = new maplibregl.Marker({ element: markerElement('#ffffff', t('Selected point on chart'), 14) });
      rangeMarkersRef.current = [new maplibregl.Marker({ element: rangeEndElement(t('Segment start')) }), new maplibregl.Marker({ element: rangeEndElement(t('Segment end')) })];
      setReady(true);
    });
    // Single missing tiles are normal (offline, rate limits); only a map that never loaded is a failure.
    map.on('error', () => {
      if (!loadedRef.current && !disposed) setFailed(true);
    });
    map.getCanvas().addEventListener('webglcontextlost', () => {
      if (!disposed) setFailed(true);
    });

    return () => {
      disposed = true;
      loadedRef.current = false;
      fittedRef.current = false;
      scrubMarkerRef.current = null;
      rangeMarkersRef.current = [];
      mapRef.current = null;
      setReady(false);
      map.remove();
    };
  }, [samples]);

  const rangeStart = range?.start ?? null;
  const rangeEnd = range?.end ?? null;
  useEffect(() => {
    const map = mapRef.current;
    const marker = scrubMarkerRef.current;
    if (!ready || !map || !marker) return;
    const hasRange = rangeStart !== null && rangeEnd !== null;
    const sample = hasRange ? null : sampleForPointIndex(samples, scrubIndex);
    if (sample) marker.setLngLat([sample.lon, sample.lat]).addTo(map);
    else marker.remove();
    setLine(map, PROGRESS_SOURCE, sample ? lineBetween(samples, samples[0].index, sample.index) : EMPTY_LINE);
    setLine(map, RANGE_SOURCE, hasRange ? lineBetween(samples, rangeStart, rangeEnd) : EMPTY_LINE);
    // The plain route steps back while a point or a range is drawn over it.
    const dim = hasRange ? 0.35 : sample ? 0.55 : 1;
    map.setPaintProperty(ROUTE_LINE, 'line-opacity', 0.98 * dim);
    map.setPaintProperty(`${ROUTE_LINE}-casing`, 'line-opacity', 0.55 * dim);
    map.setPaintProperty(`${ROUTE_LINE}-glow`, 'line-opacity', 0.32 * dim);
    const ends = hasRange ? [sampleForPointIndex(samples, rangeStart), sampleForPointIndex(samples, rangeEnd)] : [null, null];
    rangeMarkersRef.current.forEach((end, at) => {
      const point = ends[at];
      if (point) end.setLngLat([point.lon, point.lat]).addTo(map);
      else end.remove();
    });
  }, [ready, samples, scrubIndex, rangeStart, rangeEnd]);

  const focusStart = focus?.start ?? null;
  const focusEnd = focus?.end ?? null;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const inside = focusStart !== null && focusEnd !== null ? samples.filter((sample) => sample.index >= focusStart && sample.index <= focusEnd) : [];
    // Nothing to do until a zoom happens; after one, clearing it brings the whole route back.
    if (inside.length < 2 && !fittedRef.current) return;
    fittedRef.current = inside.length >= 2;
    const target = inside.length >= 2 ? inside : samples;
    map.fitBounds(routeBounds(target), { padding: FIT_PADDING, pitch: map.getPitch(), bearing: map.getBearing(), maxZoom: 17, duration: 700 });
  }, [ready, samples, focusStart, focusEnd]);

  if (failed) return <MapFallback />;

  return (
    <div className="g-route-map-shell" dir="ltr">
      <div ref={containerRef} dir="ltr" className="g-route-map" role="region" aria-label={t('Route map')} data-testid="workout-route-map" />
      {paceLegend ? (
        <div className="g-map-legend" dir="rtl" role="img" aria-label={`${t('Pace along the route')}: ${t('Slow')} ${formatOverlayValue('pace', paceLegend.high)}, ${t('Fast')} ${formatOverlayValue('pace', paceLegend.low)}`}>
          <span>{t('Slow')}</span>
          <bdi dir="ltr" className="g-num">{formatOverlayValue('pace', paceLegend.high)}</bdi>
          <i className="g-map-legend-bar" style={{ background: `linear-gradient(to left, ${PACE_RAMP.join(', ')})` }} />
          <bdi dir="ltr" className="g-num">{formatOverlayValue('pace', paceLegend.low)}</bdi>
          <span>{t('Fast')}</span>
        </div>
      ) : null}
    </div>
  );
}

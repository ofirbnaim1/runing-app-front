import { t } from '../../i18n/i18n.ts';
import maplibregl, { type GeoJSONSource, type IControl, type Map as MlMap, type Marker as MlMarker, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { mainBearing, routeBounds, ROUTE_PLAIN_COLOR, sampleForPointIndex, type RouteSample } from '../../utils/streamOverlay';
import type { IndexRange } from '../../utils/streamStrips';

// B11/W5: 3D route map. This module (and MapLibre GL with it) is loaded lazily from WorkoutStreamsSection,
// so it stays out of the main bundle. Tiles are OpenStreetMap raster (no API key, attribution required);
// terrain is the free AWS Open Data Terrarium dataset.
const OSM_TILES = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
const TERRAIN_TILES = ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
const TERRAIN_ATTRIBUTION = 'Terrain: Mapzen/AWS Open Data';
const EXAGGERATION = 1.5;
const PITCH_3D = 60;
const ROUTE_SOURCE = 'route';
const ROUTE_LINE = 'route-line';
// Sketch A: the route is one plain colour; the stretch up to the chart point and the selected range are drawn over it.
const PROGRESS_SOURCE = 'route-progress';
const PROGRESS_LINE = 'route-progress-line';
const PROGRESS_COLOR = '#c3a6ff';
const RANGE_SOURCE = 'route-range';
const RANGE_LINE = 'route-range-line';
const RANGE_COLOR = '#e3a0ff';
const FIT_PADDING = 44;

function buildStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: { type: 'raster', tiles: OSM_TILES, tileSize: 256, maxzoom: 19, attribution: OSM_ATTRIBUTION },
      'terrain-dem': { type: 'raster-dem', tiles: TERRAIN_TILES, tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: TERRAIN_ATTRIBUTION },
      'hillshade-dem': { type: 'raster-dem', tiles: TERRAIN_TILES, tileSize: 256, maxzoom: 15, encoding: 'terrarium' },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#1a1722' } },
      { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-brightness-max': 0.86, 'raster-saturation': -0.15 } },
      {
        id: 'hillshade',
        type: 'hillshade',
        source: 'hillshade-dem',
        paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': '#1a1722', 'hillshade-highlight-color': '#ffffff' },
      },
    ],
    sky: {
      'sky-color': '#2b2540',
      'horizon-color': '#a98bff',
      'fog-color': '#1a1722',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.7,
      'fog-ground-blend': 0.9,
    },
  };
}

function markerElement(color: string, label: string, size = 16): HTMLDivElement {
  const element = document.createElement('div');
  element.style.cssText = `width:${size}px;height:${size}px;border-radius:999px;background:${color};border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.5);`;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  return element;
}

/** Toggle button control styled like the MapLibre control group. */
class ViewToggleControl implements IControl {
  private container: HTMLDivElement | null = null;
  private button: HTMLButtonElement | null = null;
  constructor(private readonly onClick: () => void) {}
  onAdd(): HTMLElement {
    const container = document.createElement('div');
    container.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const button = document.createElement('button');
    button.type = 'button';
    button.style.fontWeight = '700';
    button.style.fontSize = '13px';
    // The app's dark theme makes plain buttons near-white; MapLibre's control group is a white pill.
    button.style.color = '#1f1b24';
    button.addEventListener('click', this.onClick);
    container.appendChild(button);
    this.container = container;
    this.button = button;
    this.setState(true);
    return container;
  }
  onRemove(): void {
    this.container?.remove();
    this.container = null;
    this.button = null;
  }
  /** `is3d` is the current view; the button offers the other one. */
  setState(is3d: boolean): void {
    if (!this.button) return;
    this.button.textContent = is3d ? '2D' : '3D';
    const label = is3d ? t('Switch to flat 2D map') : t('Switch to 3D terrain map');
    this.button.title = label;
    this.button.setAttribute('aria-label', label);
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

  useEffect(() => {
    const container = containerRef.current;
    if (!container || samples.length < 2) return;
    let disposed = false;
    loadedRef.current = false;
    let map: MlMap;
    try {
      const bearing = mainBearing(samples);
      map = new maplibregl.Map({
        container,
        style: buildStyle(),
        bounds: routeBounds(samples),
        fitBoundsOptions: { padding: FIT_PADDING, pitch: PITCH_3D, bearing, maxZoom: 17 },
        pitch: PITCH_3D,
        bearing,
        maxPitch: 80,
        cooperativeGestures: true,
        attributionControl: { compact: true },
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

    let is3d = true;
    const toggle = new ViewToggleControl(() => {
      is3d = !is3d;
      if (is3d) {
        map.setTerrain({ source: 'terrain-dem', exaggeration: EXAGGERATION });
        map.setLayoutProperty('hillshade', 'visibility', 'visible');
        map.easeTo({ pitch: PITCH_3D, bearing: mainBearing(samples), duration: 700 });
      } else {
        map.setTerrain(null);
        map.setLayoutProperty('hillshade', 'visibility', 'none');
        map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
      }
      toggle.setState(is3d);
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true, showZoom: true }), 'top-right');
    map.addControl(toggle, 'top-right');
    map.addControl(new maplibregl.FullscreenControl({ container: container.parentElement ?? container }), 'top-right');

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
      try {
        map.setTerrain({ source: 'terrain-dem', exaggeration: EXAGGERATION });
      } catch {
        /* terrain is a nicety; the flat map still works */
      }
      map.addSource(ROUTE_SOURCE, {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: samples.map((s) => [s.lon, s.lat]) } },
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
        paint: { 'line-color': ROUTE_PLAIN_COLOR, 'line-width': 5, 'line-opacity': 0.98 },
      });
      map.addSource(PROGRESS_SOURCE, { type: 'geojson', data: EMPTY_LINE });
      map.addLayer({
        id: PROGRESS_LINE,
        type: 'line',
        source: PROGRESS_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': PROGRESS_COLOR, 'line-width': 5 },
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
      new maplibregl.Marker({ element: markerElement('#4ade80', t('Start')) }).setLngLat([first.lon, first.lat]).addTo(map);
      new maplibregl.Marker({ element: markerElement('#f87171', t('Finish')) }).setLngLat([last.lon, last.lat]).addTo(map);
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
    </div>
  );
}

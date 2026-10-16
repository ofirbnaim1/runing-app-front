import { t, ltr } from '../../i18n/i18n.ts';
import maplibregl, { type ExpressionSpecification, type IControl, type Map as MlMap, type Marker as MlMarker, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildLineGradient,
  mainBearing,
  rampColor,
  routeBounds,
  routeLegend,
  routeRamp,
  ROUTE_PLAIN_COLOR,
  sampleForPointIndex,
  type RouteColorMode,
  type RouteSample,
} from '../../utils/streamOverlay';
import { formatStreamPace } from '../../utils/workoutStreams';
import { SegmentedControl } from '../glass';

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

function applyColorMode(map: MlMap, samples: ReadonlyArray<RouteSample>, mode: RouteColorMode) {
  if (!map.getLayer(ROUTE_LINE)) return;
  const gradient = mode === 'plain' ? null : buildLineGradient(samples, mode);
  if (gradient) {
    map.setPaintProperty(ROUTE_LINE, 'line-gradient', gradient as ExpressionSpecification);
  } else {
    map.setPaintProperty(ROUTE_LINE, 'line-gradient', null);
    map.setPaintProperty(ROUTE_LINE, 'line-color', ROUTE_PLAIN_COLOR);
  }
}

function MapFallback() {
  return (
    <div className="g-route-map flex items-center justify-center p-4 text-center" dir="ltr" data-testid="workout-route-map-fallback" role="status">
      <p className="g-small g-muted m-0" dir="auto">{t('The interactive map is not available on this device. Your route is still saved with the run.')}</p>
    </div>
  );
}

export default function WorkoutRouteMap({ samples, scrubIndex = null }: { samples: RouteSample[]; scrubIndex?: number | null }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  const scrubMarkerRef = useRef<MlMarker | null>(null);
  const loadedRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const paceLegend = useMemo(() => routeLegend(samples, 'pace'), [samples]);
  const hrLegend = useMemo(() => routeLegend(samples, 'hr'), [samples]);
  const [mode, setMode] = useState<RouteColorMode>(() => (paceLegend ? 'pace' : hrLegend ? 'hr' : 'plain'));
  const modeRef = useRef(mode);
  modeRef.current = mode;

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
        fitBoundsOptions: { padding: 44, pitch: PITCH_3D, bearing, maxZoom: 17 },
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
        lineMetrics: true,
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
      applyColorMode(map, samples, modeRef.current);
      const first = samples[0];
      const last = samples[samples.length - 1];
      new maplibregl.Marker({ element: markerElement('#4ade80', t('Start')) }).setLngLat([first.lon, first.lat]).addTo(map);
      new maplibregl.Marker({ element: markerElement('#f87171', t('Finish')) }).setLngLat([last.lon, last.lat]).addTo(map);
      scrubMarkerRef.current = new maplibregl.Marker({ element: markerElement('#ffffff', t('Selected point on chart'), 14) });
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
      scrubMarkerRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, [samples]);

  useEffect(() => {
    const map = mapRef.current;
    if (map && loadedRef.current) applyColorMode(map, samples, mode);
  }, [mode, samples]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = scrubMarkerRef.current;
    if (!map || !marker) return;
    const sample = sampleForPointIndex(samples, scrubIndex);
    if (sample) marker.setLngLat([sample.lon, sample.lat]).addTo(map);
    else marker.remove();
  }, [scrubIndex, samples]);

  if (failed) return <MapFallback />;

  const modeOptions: Array<{ value: RouteColorMode; label: string }> = [];
  if (paceLegend) modeOptions.push({ value: 'pace', label: t('Pace') });
  if (hrLegend) modeOptions.push({ value: 'hr', label: t('Heart rate') });
  if (modeOptions.length > 0) modeOptions.push({ value: 'plain', label: t('Plain') });
  const legend = mode === 'pace' ? paceLegend : mode === 'hr' ? hrLegend : null;
  const ramp = mode === 'plain' ? null : routeRamp(mode);
  const gradientCss = ramp ? `linear-gradient(90deg, ${[0, 0.5, 1].map((stop) => rampColor(ramp, stop)).join(', ')})` : '';

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="g-route-map-shell" dir="ltr">
        <div ref={containerRef} dir="ltr" className="g-route-map" role="region" aria-label={t('Route map')} data-testid="workout-route-map" />
      </div>
      {modeOptions.length > 1 ? (
        <SegmentedControl ariaLabel={t('Color the route by')} value={mode} onChange={setMode} options={modeOptions} />
      ) : null}
      {legend && ramp ? (
        <div className="flex flex-col gap-1" dir="ltr" data-testid="route-legend">
          <div aria-hidden="true" style={{ height: 8, borderRadius: 999, background: gradientCss }} />
          <div className="g-small g-muted flex justify-between tabular-nums">
            {mode === 'pace' ? (
              <>
                <span>{t('Slow')} {ltr(formatStreamPace(legend.high))}</span>
                <span>{t('Fast')} {ltr(formatStreamPace(legend.low))}</span>
              </>
            ) : (
              <>
                <span>{ltr(`${Math.round(legend.low)} ${t('bpm')}`)}</span>
                <span>{ltr(`${Math.round(legend.high)} ${t('bpm')}`)}</span>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

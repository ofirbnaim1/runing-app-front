import { t } from '../../i18n/i18n.ts';
import maplibregl, { type Map as MlMap, type Marker as MlMarker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { routeBounds } from '../../utils/streamOverlay';
import { buildRouteMapStyle, RTL_TEXT_PLUGIN } from '../workouts/routeMapStyle';

// Run comparison: the reference run's route on the "milky night" map, with one dot per run at the distance read on
// the chart. Loaded lazily from CompareStreamChart, so MapLibre stays out of the main bundle.
const ROUTE_SOURCE = 'compare-route';
const ROUTE_COLOR = '#a98bff';
const FIT_PADDING = 36;

export type CompareMapDot = { activityId: string; color: string; label: string; lat: number; lon: number };

function ensureRtlTextPlugin() {
  try {
    if (maplibregl.getRTLTextPluginStatus() === 'unavailable') void maplibregl.setRTLTextPlugin(RTL_TEXT_PLUGIN, true).catch(() => {});
  } catch {
    /* Hebrew labels are a nicety; the map works without them */
  }
}

function dotElement(color: string, label: string): HTMLDivElement {
  const element = document.createElement('div');
  element.style.cssText = `width:14px;height:14px;border-radius:999px;background:${color};border:2px solid #14121a;box-shadow:0 0 0 2px rgba(255,255,255,.55),0 1px 6px rgba(0,0,0,.5);`;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  return element;
}

export default function CompareRouteMap({ route, dots }: { route: Array<{ lat: number; lon: number }>; dots: CompareMapDot[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MlMap | null>(null);
  const markersRef = useRef<Map<string, MlMarker>>(new Map());
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || route.length < 2) return;
    let map: MlMap;
    try {
      ensureRtlTextPlugin();
      map = new maplibregl.Map({
        container,
        style: buildRouteMapStyle(),
        bounds: routeBounds(route),
        fitBoundsOptions: { padding: FIT_PADDING, maxZoom: 17 },
        cooperativeGestures: true,
        attributionControl: { compact: true },
        canvasContextAttributes: { preserveDrawingBuffer: true },
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': t('Use Ctrl + scroll to zoom the map'),
          'CooperativeGesturesHandler.MacHelpText': t('Use ⌘ + scroll to zoom the map'),
          'CooperativeGesturesHandler.MobileHelpText': t('Use two fingers to move the map'),
          'NavigationControl.ZoomIn': t('Zoom in'),
          'NavigationControl.ZoomOut': t('Zoom out'),
        },
      });
    } catch {
      setFailed(true);
      return;
    }
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false, showZoom: true }), 'top-right');
    map.once('idle', () => {
      container.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show');
    });
    map.on('load', () => {
      map.addSource(ROUTE_SOURCE, {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.map((p) => [p.lon, p.lat]) } },
      });
      map.addLayer({
        id: `${ROUTE_SOURCE}-glow`,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ROUTE_COLOR, 'line-width': 12, 'line-blur': 7, 'line-opacity': 0.28 },
      });
      map.addLayer({
        id: ROUTE_SOURCE,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ROUTE_COLOR, 'line-width': 4, 'line-opacity': 0.9 },
      });
    });
    const markers = markersRef.current;
    return () => {
      markers.forEach((marker) => marker.remove());
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [route]);

  // Dots move with the chart: an existing marker is moved, a new run gets one, a run without a position loses it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const seen = new Set<string>();
    dots.forEach((dot) => {
      seen.add(dot.activityId);
      const marker = markers.get(dot.activityId);
      if (marker) marker.setLngLat([dot.lon, dot.lat]);
      else markers.set(dot.activityId, new maplibregl.Marker({ element: dotElement(dot.color, dot.label) }).setLngLat([dot.lon, dot.lat]).addTo(map));
    });
    markers.forEach((marker, id) => {
      if (!seen.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    });
  }, [dots, route]);

  if (failed) {
    return (
      <div className="g-route-map flex items-center justify-center p-4 text-center" role="status">
        <p className="g-small g-muted m-0">{t('The interactive map is not available on this device. Your route is still saved with the run.')}</p>
      </div>
    );
  }
  return (
    <div className="g-route-map-shell">
      <div ref={containerRef} className="g-route-map" dir="ltr" aria-label={t('Runs on the map')} role="region" data-testid="compare-route-map" />
    </div>
  );
}

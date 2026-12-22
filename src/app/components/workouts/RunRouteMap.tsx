import { t } from '../../i18n/i18n.ts';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildLineGradient, formatOverlayValue, PACE_RAMP, routeBounds, routeLegend, ROUTE_PLAIN_COLOR, type RouteSample } from '../../utils/streamOverlay';
import { buildRouteMapStyle, RTL_TEXT_PLUGIN } from './routeMapStyle';

// The route map in the run summary card (owner 2026-12-22): the route coloured by pace like Garmin Connect
// (red fast -> orange -> yellow -> green -> blue slow), zoom in / out and the slow-fast legend. Nothing else:
// no relief, no 3D, no fullscreen, no link to the charts. Loaded lazily, so MapLibre stays out of the main bundle.
const ROUTE_SOURCE = 'route';
const ROUTE_LINE = 'route-line';
const FIT_PADDING = 32;

function ensureRtlTextPlugin() {
  try {
    if (maplibregl.getRTLTextPluginStatus() === 'unavailable') void maplibregl.setRTLTextPlugin(RTL_TEXT_PLUGIN, true).catch(() => {});
  } catch {
    /* Hebrew labels are a nicety; the map works without them */
  }
}

/** Start / finish: a dark dot ringed in colour. */
function markerElement(color: string, label: string): HTMLDivElement {
  const element = document.createElement('div');
  element.style.cssText = `width:14px;height:14px;border-radius:999px;background:#14121a;border:3px solid ${color};box-shadow:0 1px 4px rgba(0,0,0,.5);`;
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', label);
  return element;
}

export default function RunRouteMap({ samples }: { samples: RouteSample[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);
  const paceLegend = useMemo(() => (buildLineGradient(samples, 'pace') ? routeLegend(samples, 'pace') : null), [samples]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || samples.length < 2) return;
    let disposed = false;
    let loaded = false;
    let map: MlMap;
    try {
      ensureRtlTextPlugin();
      map = new maplibregl.Map({
        container,
        style: buildRouteMapStyle(),
        bounds: routeBounds(samples),
        fitBoundsOptions: { padding: FIT_PADDING, maxZoom: 17 },
        // Flat, north up: zoom only.
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        // One finger keeps scrolling the page on a phone; two fingers (or Ctrl + scroll) move the map.
        cooperativeGestures: true,
        attributionControl: false,
        // The athlete's "cards from the screen" share reads the map pixels back.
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
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false, showZoom: true }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    // The compact attribution opens itself when the credits change; start it collapsed, the (i) still opens it.
    const collapseAttribution = () => {
      container.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show');
    };
    map.once('idle', collapseAttribution);

    map.on('load', () => {
      if (disposed) return;
      loaded = true;
      collapseAttribution();
      const gradient = buildLineGradient(samples, 'pace');
      map.addSource(ROUTE_SOURCE, {
        type: 'geojson',
        lineMetrics: true,
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: samples.map((s) => [s.lon, s.lat]) } },
      });
      // A dark casing keeps the colours readable on the night map; no glow.
      map.addLayer({
        id: `${ROUTE_LINE}-casing`,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0d0b12', 'line-width': 7, 'line-opacity': 0.6 },
      });
      map.addLayer({
        id: ROUTE_LINE,
        type: 'line',
        source: ROUTE_SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: gradient
          ? { 'line-gradient': gradient as never, 'line-width': 4 }
          : { 'line-color': ROUTE_PLAIN_COLOR, 'line-width': 4 },
      });
      const first = samples[0];
      const last = samples[samples.length - 1];
      new maplibregl.Marker({ element: markerElement('#3aa655', t('Start')) }).setLngLat([first.lon, first.lat]).addTo(map);
      new maplibregl.Marker({ element: markerElement('#f6f3fa', t('Finish')) }).setLngLat([last.lon, last.lat]).addTo(map);
    });
    // Single missing tiles are normal; only a map that never loaded is a failure.
    map.on('error', () => {
      if (!loaded && !disposed) setFailed(true);
    });
    map.getCanvas().addEventListener('webglcontextlost', () => {
      if (!disposed) setFailed(true);
    });
    return () => {
      disposed = true;
      map.remove();
    };
  }, [samples]);

  if (failed) {
    return (
      <div className="g-route-map flex items-center justify-center p-4 text-center" dir="ltr" data-testid="workout-route-map-fallback" role="status">
        <p className="g-small g-muted m-0" dir="auto">{t('The interactive map is not available on this device. Your route is still saved with the run.')}</p>
      </div>
    );
  }

  return (
    <div className="g-route-map-shell" dir="ltr">
      <div ref={containerRef} dir="ltr" className="g-route-map" role="region" aria-label={t('Route map')} data-testid="workout-route-map" />
      {paceLegend ? (
        <div className="g-map-legend" dir="rtl" role="img" aria-label={`${t('Pace along the route')}: ${t('Slow')} ${formatOverlayValue('pace', paceLegend.high)}, ${t('Fast')} ${formatOverlayValue('pace', paceLegend.low)}`} data-testid="route-map-legend">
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

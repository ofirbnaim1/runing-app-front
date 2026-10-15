import { t } from '../../i18n/i18n.ts';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import type { LatLon } from '../../utils/workoutStreams';

// B11: route map. This module (and Leaflet with it) is loaded lazily from WorkoutStreamsSection,
// so it stays out of the main bundle. Tiles are OpenStreetMap: no API key, attribution required.
const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

export default function WorkoutRouteMap({ route }: { route: LatLon[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || route.length < 2) return;
    const map = L.map(container, { zoomControl: true, attributionControl: true, scrollWheelZoom: false });
    L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    const latLngs = route.map((point) => L.latLng(point.lat, point.lon));
    const line = L.polyline(latLngs, { color: '#a98bff', weight: 4, opacity: 0.95 }).addTo(map);
    L.circleMarker(latLngs[0], { radius: 7, color: '#ffffff', weight: 2, fillColor: '#4ade80', fillOpacity: 1 }).bindTooltip(t('Start')).addTo(map);
    L.circleMarker(latLngs[latLngs.length - 1], { radius: 7, color: '#ffffff', weight: 2, fillColor: '#f87171', fillOpacity: 1 }).bindTooltip(t('Finish')).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [24, 24] });
    return () => {
      map.remove();
    };
  }, [route]);

  return <div ref={containerRef} dir="ltr" className="g-route-map" role="region" aria-label={t('Route map')} data-testid="workout-route-map" />;
}

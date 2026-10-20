import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';

// "Milky night": a dark lilac-charcoal vector map from OpenFreeMap (free, no API key, OpenMapTiles schema).
// Only what helps read a run is drawn: water, parks, roads, paths and a few place names. No shops, no house numbers.
// Relief mode adds hillshade from the free AWS Open Data Terrarium dataset (and 3D terrain, set by the map).
export const VECTOR_TILES = 'https://tiles.openfreemap.org/planet';
export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const TERRAIN_TILES = ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];
export const MAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';
export const TERRAIN_ATTRIBUTION = 'Terrain: Mapzen/AWS Open Data';
// Hebrew place names need the RTL shaping plugin; loaded lazily, only when a label in an RTL script is drawn.
export const RTL_TEXT_PLUGIN = 'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js';

export const MAP_COLORS = {
  land: '#17151d',
  water: '#1d2433',
  park: '#1b2420',
  building: '#1d1b25',
  path: '#2a2633',
  minor: '#221f2a',
  road: '#2f2b3a',
  label: '#7a7389',
  halo: '#17151d',
} as const;

export const HILLSHADE_LAYER = 'hillshade';

const FONT = ['Noto Sans Regular'];
const NAME = ['coalesce', ['get', 'name:he'], ['get', 'name']];
const width = (stops: Array<[number, number]>) => ['interpolate', ['exponential', 1.4], ['zoom'], ...stops.flat()];
const roadClass = (classes: string[]) => ['match', ['get', 'class'], classes, true, false];

const layers: LayerSpecification[] = [
  { id: 'background', type: 'background', paint: { 'background-color': MAP_COLORS.land } },
  { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': MAP_COLORS.park, 'fill-opacity': 0.9 } },
  {
    id: 'landcover-green',
    type: 'fill',
    source: 'omt',
    'source-layer': 'landcover',
    filter: roadClass(['grass', 'wood', 'farmland']) as never,
    paint: { 'fill-color': MAP_COLORS.park, 'fill-opacity': 0.7 },
  },
  { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': MAP_COLORS.water } },
  { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', paint: { 'line-color': MAP_COLORS.water, 'line-width': width([[10, 0.6], [16, 3]]) as never } },
  {
    id: HILLSHADE_LAYER,
    type: 'hillshade',
    source: 'hillshade-dem',
    layout: { visibility: 'none' },
    paint: { 'hillshade-exaggeration': 0.5, 'hillshade-shadow-color': '#08070c', 'hillshade-highlight-color': '#4a4060', 'hillshade-accent-color': '#221d2c' },
  },
  { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': MAP_COLORS.building, 'fill-opacity': 0.7 } },
  {
    id: 'path',
    type: 'line',
    source: 'omt',
    'source-layer': 'transportation',
    minzoom: 13,
    filter: roadClass(['path', 'track']) as never,
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': MAP_COLORS.path, 'line-width': width([[13, 0.6], [18, 2.2]]) as never, 'line-dasharray': [2, 1.5] },
  },
  {
    id: 'road-minor',
    type: 'line',
    source: 'omt',
    'source-layer': 'transportation',
    filter: roadClass(['minor', 'service', 'tertiary']) as never,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': MAP_COLORS.minor, 'line-width': width([[12, 0.5], [18, 9]]) as never },
  },
  {
    id: 'road-major',
    type: 'line',
    source: 'omt',
    'source-layer': 'transportation',
    filter: roadClass(['motorway', 'trunk', 'primary', 'secondary']) as never,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': MAP_COLORS.road, 'line-width': width([[8, 0.8], [18, 14]]) as never },
  },
  {
    id: 'place-label',
    type: 'symbol',
    source: 'omt',
    'source-layer': 'place',
    filter: roadClass(['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood']) as never,
    layout: { 'text-field': NAME as never, 'text-font': FONT, 'text-size': 12, 'text-max-width': 8 },
    paint: { 'text-color': MAP_COLORS.label, 'text-halo-color': MAP_COLORS.halo, 'text-halo-width': 1.4 },
  },
  {
    id: 'park-label',
    type: 'symbol',
    source: 'omt',
    'source-layer': 'park',
    minzoom: 13,
    layout: { 'text-field': NAME as never, 'text-font': FONT, 'text-size': 11.5, 'text-max-width': 8 },
    paint: { 'text-color': '#6f8a7c', 'text-halo-color': MAP_COLORS.halo, 'text-halo-width': 1.2 },
  },
];

export function buildRouteMapStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      omt: { type: 'vector', url: VECTOR_TILES, attribution: MAP_ATTRIBUTION },
      'terrain-dem': { type: 'raster-dem', tiles: TERRAIN_TILES, tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: TERRAIN_ATTRIBUTION },
      'hillshade-dem': { type: 'raster-dem', tiles: TERRAIN_TILES, tileSize: 256, maxzoom: 15, encoding: 'terrarium' },
    },
    layers,
    sky: {
      'sky-color': '#211d2c',
      'horizon-color': '#6d5a8f',
      'fog-color': MAP_COLORS.land,
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.7,
      'fog-ground-blend': 0.9,
    },
  };
}

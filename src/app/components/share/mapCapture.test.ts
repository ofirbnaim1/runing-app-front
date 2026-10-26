import assert from 'node:assert/strict';
import test from 'node:test';
import { mapCreditText, skipMapNode } from './mapCapture.ts';

const node = (...selectors: string[]) => ({ matches: (selector: string) => selectors.some((item) => selector.split(',').map((part) => part.trim()).includes(item)) });

test('the DOM pass leaves out the map pixels, MapLibre buttons and the overlays it repaints', () => {
  assert.equal(skipMapNode(node('canvas.maplibregl-canvas')), true);
  assert.equal(skipMapNode(node('.maplibregl-control-container')), true);
  assert.equal(skipMapNode(node('.g-map-legend')), true);
  assert.equal(skipMapNode(node('.maplibregl-marker')), true);
  assert.equal(skipMapNode(node('.g-route-map')), false);
  assert.equal(skipMapNode({}), false);
  assert.equal(skipMapNode(null), false);
});

test('the credit line is the map attribution on one line, or the OpenStreetMap credit', () => {
  assert.equal(mapCreditText('  © OpenMapTiles\n © OpenStreetMap contributors '), '© OpenMapTiles © OpenStreetMap contributors');
  assert.equal(mapCreditText(''), '© OpenStreetMap');
  assert.equal(mapCreditText(undefined), '© OpenStreetMap');
});

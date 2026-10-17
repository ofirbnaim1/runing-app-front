import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync('src/styles/glass.css', 'utf8');

test('Milky Orchid card tokens (ui-conventions 5.1)', () => {
  assert.match(css, /--g-card-bg: linear-gradient\(180deg, rgba\(255, 255, 255, 0\.085\) 0%, rgba\(255, 255, 255, 0\.045\) 100%\)/);
  assert.match(css, /--g-card-blur: blur\(20px\) saturate\(150%\)/);
  assert.match(css, /--g-card-border: 1px solid rgba\(255, 255, 255, 0\.12\)/);
  assert.match(css, /--g-card-radius: 20px/);
  assert.match(css, /--g-tile-bg: rgba\(255, 255, 255, 0\.04\)/);
  assert.match(css, /--g-tile-radius: 14px/);
  assert.match(css, /--g-card-fallback: rgba\(34, 32, 44, 0\.92\)/);
  assert.match(css, /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\)/);
  assert.doesNotMatch(css, /\.g-panel\b/);
});

test('desktop type scale: body 16px at 1024+, 17px at 1600+, Hebrew labels untracked', () => {
  assert.match(css, /@media \(min-width: 1024px\) \{\s*:root \{[^}]*--text-sm: 16px;/);
  assert.match(css, /@media \(min-width: 1600px\) \{\s*:root \{[^}]*--text-sm: 17px;/);
  assert.match(css, /--text-base: 17px/);
  assert.match(css, /--text-xs: 14px/);
  assert.match(css, /:is\(\[dir='rtl'\], :lang\(he\)\) :is\(\.g-label, \.uppercase\) \{\s*text-transform: none;\s*letter-spacing: 0;/);
});

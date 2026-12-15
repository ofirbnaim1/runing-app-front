import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const css = readFileSync(resolve(process.cwd(), 'src/styles/glass.css'), 'utf8');

// Owner 2026-12-11: a 35 km FRTK with an open (lap) warm-up and cool-down drew them as one-minute slivers at the
// card's edges, and their names under the strip were cut to a single letter. Since 2026-12-15 the card draws the
// app's one chart (StructureStrip), whose side chapters have a fixed room of their own, whatever the step weighs.
test('the home strip gives an open warm-up and cool-down room for their names, block and name alike', () => {
  assert.match(css, /\.g-ss-ch\.is-side \{ flex: 0 0 max\(20%, 62px\); \}/);
  assert.match(css, /\.g-ss\.is-both \.g-ss-ch\.is-side \{ flex-basis: max\(17%, 62px\); \}/);
});

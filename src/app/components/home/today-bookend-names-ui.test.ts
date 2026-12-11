import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/components/home/TodayCard.tsx'), 'utf8');

// Owner 2026-12-11: a 35 km FRTK with an open (lap) warm-up and cool-down drew them as one-minute slivers at the
// card's edges, and their names under the strip were cut to a single letter.
test('the home strip gives an open warm-up and cool-down room for their names, block and name alike', () => {
  assert.match(source, /if \(chapter\.main \|\| !stepKeys\.has\(chapter\.key\)\) continue;/);
  assert.match(source, /chapter\.label\.length \* NAME_CHAR_PX/);
  // The same floored weight grows the block and its name, so they stay aligned.
  assert.match(source, /<span key=\{segment\.key\} style=\{\{ flexGrow: weightOf\(segment\.key, segment\.weight\) \}\}>/);
  assert.match(source, /flexGrow: weightOf\(chapter\.key, chapter\.weight\), flexBasis: 0/);
  assert.match(source, /const room = \(weightOf\(chapter\.key, chapter\.weight\) \/ chapterTotal\) \* width;/);
});

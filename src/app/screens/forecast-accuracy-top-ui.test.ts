import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('Forecast accuracy: back and the info button share one row, no separate actions row under the hidden title', () => {
  const screen = read('src/app/screens/RaceForecastAccuracy.tsx');
  const header = screen.slice(screen.indexOf('<PageHeader'), screen.indexOf('/>', screen.indexOf('title={t(\'Forecast accuracy\')}')));
  assert.match(header, /leading=\{\(\s*<div className="flex min-w-0 items-center justify-between gap-3">\s*<PageBackNavigation[^>]*\/>\s*\{infoButton\}\s*<\/div>/);
  assert.doesNotMatch(header, /actions=/);
});

test('Forecast accuracy: times align under their labels, a missing result is a muted note, the athlete goal shows once', () => {
  const screen = read('src/app/screens/RaceForecastAccuracy.tsx');
  // dir="ltr" on the cell pushed the time to the far edge, away from its RTL label/header.
  assert.doesNotMatch(screen, /className="g-rf-time g-num" dir="ltr"/);
  assert.doesNotMatch(screen, /<td className="g-num" dir="ltr">/);
  assert.match(screen, /<span className="g-small g-muted font-normal">\{item\.forecastFrozen \? t\('No result found'\) : t\('After the race'\)\}/);
  assert.match(screen, /item\.athleteGoalSeconds && item\.athleteGoalSeconds !== item\.approvedGoalSeconds/);
});

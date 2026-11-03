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

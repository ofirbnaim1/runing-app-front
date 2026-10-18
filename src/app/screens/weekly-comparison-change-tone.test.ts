import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const table = read('src/app/components/progress/WeekTable.tsx');
const weekly = read('src/app/components/progress/WeeklyTab.tsx');

test('a week-over-week volume decrease is shown in a neutral color, not red', () => {
  // The colour comes from the shared status mapping (utils/statusTone): up = good, down / flat = neutral.
  assert.match(table, /getStatusTone\('good'\)\.textClass/);
  assert.match(table, /getStatusTone\('neutral'\)\.textClass/);
  assert.doesNotMatch(table, /text-red-\d+|g-tone-bad|text-emerald/);
});

test('the week-by-week table is column-aligned: fixed layout, start-aligned cells, tabular digits, six rows then show more', () => {
  assert.match(table, /table-fixed/);
  assert.match(table, /<colgroup>/);
  assert.match(table, /text-start/);
  assert.doesNotMatch(table, /text-end|truncate/);
  assert.match(table, /g-num/);
  assert.match(table, /TABLE_PREVIEW_ROWS/);
  assert.match(table, /t\('Show more'\)/);
  assert.doesNotMatch(table, /zinc-|components\/ui\//);
});

test('the Weekly tab retries a failed load and shows skeletons while loading', () => {
  assert.match(weekly, /<GlassErrorState[\s\S]*?onRetry=\{\(\) => setReloadKey\(\(key\) => key \+ 1\)\}/);
  assert.match(weekly, /data-testid="progress-skeleton"/);
  assert.match(weekly, /runs === null\) return <Skeleton \/>/);
});

test('change labels carry a sign so direction does not depend on color', () => {
  assert.match(table, /\$\{up \? '\+' : '−'\}\$\{Math\.abs\(pct\)\.toFixed\(1\)\}%/);
  assert.match(table, /<Arrow aria-hidden="true"/);
});

test('the chart offers 4, 12 and 26 weeks, defaults to 12 and the old "Your average / נרצו" wording is gone', () => {
  const util = read('src/app/utils/progressWeeks.ts');
  assert.match(util, /PROGRESS_RANGES = \[4, 12, 26\]/);
  assert.match(util, /DEFAULT_PROGRESS_RANGE: ProgressRange = 12/);
  assert.doesNotMatch(read('src/app/i18n/he/week.ts'), /נרצו/);
});

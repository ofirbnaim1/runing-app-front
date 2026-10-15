import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WeeklyComparison.tsx'), 'utf8');
const toneFunction = source.slice(source.indexOf('function getChangeTone'), source.indexOf('function ChangeCell'));

test('a week-over-week volume decrease is shown in a neutral color, not red', () => {
  // The colour comes from the shared status mapping (utils/statusTone): up = good, down / flat = neutral.
  assert.match(toneFunction, /return getStatusTone\(getChangeMeaning\(state\)\)\.textClass;/);
  assert.doesNotMatch(toneFunction, /text-red-\d+|g-tone-bad|text-emerald/);
});

test('the week-by-week table retries a failed load and shows skeletons while loading', () => {
  assert.match(source, /<GlassErrorState[\s\S]*?onRetry=\{\(\) => setReloadKey\(\(key\) => key \+ 1\)\}/);
  assert.match(source, /data-testid="weekly-table-skeleton"/);
  assert.doesNotMatch(source, /zinc-|components\/ui\//);
});

test('change labels carry a sign so direction does not depend on color', () => {
  assert.match(source, /label: `\$\{raw > 0 \? '\+' : '−'\}\$\{Math\.abs\(raw\)\.toFixed\(1\)\}%`/);
  assert.match(source, /<ArrowDown aria-hidden="true"/);
  assert.match(source, /<ArrowUp aria-hidden="true"/);
});

test('the week-by-week table has no "All weeks" option and asks the API for at most 12 weeks', () => {
  const overview = readFileSync(resolve(process.cwd(), 'src/app/components/weekly/WeeklyOverview.tsx'), 'utf8');
  assert.doesNotMatch(source, /All weeks|value="all"|visibleRange === 'all'/);
  assert.match(source, /WEEKLY_RANGE_OPTIONS\.map\(\(option\) => \(/);
  // The request and the table share the capped week list from utils/weeklyComparisonWeeks.
  assert.match(source, /const weekOptions = buildWeekOptions\(runningWorkouts\);\s*if \(weekOptions\.length >= 2\) \{\s*const response = await compareWeekly\(/);
  assert.doesNotMatch(source, /function buildWeekOptions/);
  assert.doesNotMatch(overview, />All weeks</);
});

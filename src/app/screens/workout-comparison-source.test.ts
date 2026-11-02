import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8');
const source = read('src/app/screens/WorkoutComparison.tsx');

test('chips, chart, picker and the Workouts selection share one colour per activityId (Workouts only keeps the selection count)', () => {
  const selector = read('src/app/components/WorkoutSelector.tsx');
  const workouts = read('src/app/screens/Workouts.tsx');

  assert.match(source, /assignCompareColorSlots\(\s*\[\.\.\.selectedWorkoutIds, \.\.\.comparedItems\.map\(\(item\) => item\.activityId\)\],\s*colorSlotsRef\.current,?\s*\)/);
  assert.match(source, /\.\.\.getCompareColor\(colorSlots, item\.activityId\)/);
  assert.match(source, /const style = getCompareColor\(colorSlots, workout\.id\)/);
  assert.match(source, /colorFor=\{\(id\) => getCompareColor\(colorSlots, id\)\}/);
  assert.doesNotMatch(source, /getCompareSeriesStyle\(|WORKOUT_COLORS|indexOf\(workout\.id\)/);

  assert.match(selector, /colorFor: \(id: string\) => CompareColorStyle/);
  assert.match(selector, /borderColor: color\.color/);
  assert.doesNotMatch(selector, /colors\[/);

  assert.doesNotMatch(workouts, /COMPARE_DOT_COLORS/);
});

test('at most six runs are compared', () => {
  assert.match(source, /const MAX_COMPARED_RUNS = 6;/);
  assert.match(source, /selectedWorkoutIds\.length < MAX_COMPARED_RUNS && !selectedWorkoutIds\.includes\(id\)/);
  assert.match(source, /maxSelections=\{MAX_COMPARED_RUNS\}/);
  assert.doesNotMatch(source, /maxSelections=\{8\}|length < 8/);
});

test('runs with different structures get a note, lose the ladder, chart and rep rows, and keep the totals', () => {
  assert.match(source, /describeComparisonStructure\(comparison\)/);
  assert.match(source, /role="note" data-testid="comparison-structure-note"/);
  assert.match(source, /\{structure\.message\}/);
  assert.match(source, /comparison && structure\.comparable \? buildRepRows\(comparison, includeEasy\) : \[\]/);
  assert.match(source, /comparison && structure\.comparable \? buildRepRows\(comparison, false\) : \[\]/);
  // The lap chart is the fallback when the runs have no streams.
  assert.match(source, /\) : structure\.comparable \? \(\s*\/\/ No streams for two runs: the step\/lap chart stands in\.\s*<GlassCard as="section" aria-labelledby="compare-chart-title"/);
  // The totals table is never gated on the structure.
  assert.match(source, /<CompareRepTable\s+rows=\{tableRows\}\s+totals=\{tableTotals\}/);
});

test('the comparison selection lives in ?ids= with the legacy state as a fallback', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');

  assert.match(source, /useState<string\[\]>\(\(\) => resolveCompareIds\(location\.search, location\.state\)\)/);
  assert.match(source, /compareSearchFor\(selectedWorkoutIds, location\.search, requestedReferenceId\)/);
  assert.match(source, /\{ replace: true, state: withoutLegacySelection\(location\.state\) \}/);
  assert.doesNotMatch(details, /Add to compare/);
  assert.doesNotMatch(details, /state: \{ selectedWorkoutIds/);
});

test('Compare opens from the Progress screen: a back button to Progress and a suggested pair when empty', () => {
  assert.match(source, /leading=\{<PageBackNavigation fallback=\{\{ to: '\/progress', label: 'Progress' \}\} \/>\}/);
  assert.doesNotMatch(source, /ProgressTabs/);
  assert.match(source, /suggestComparison\(availableWorkouts\)/);
  assert.match(source, /Compare these two/);
});

test('the verdict answers "Did I improve?" for the latest run against the run before it (or ?ref=)', () => {
  assert.match(source, /pickCompareReferenceId\(comparedItems, requestedReferenceId\)/);
  assert.match(source, /parseCompareRef\(location\.search\)/);
  assert.match(source, /buildVerdict\(comparedItems, referenceId\)/);
  assert.match(source, /<CompareVerdictCard verdict=\{verdict\} \/>/);
  // The old matrices, sentences and difference chart are gone.
  assert.doesNotMatch(source, /ComparisonMatrix|CompareDifferenceChart|CompareReferenceTable|CollapsibleCard|buildReferenceSentences|insights/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/);

  const card = read('src/app/components/compare/CompareVerdictCard.tsx');
  assert.match(card, /t\('Did I improve\?'\)/);
  assert.match(card, /data-testid="compare-verdict"/);
});

test('the run rail lists runs newest first; a chip sets the reference and the "+" opens the picker sheet', () => {
  assert.match(source, /const railWorkouts = useMemo\(\(\) => orderNewestFirst\(selectedWorkouts\), \[selectedWorkouts\]\)/);
  assert.match(source, /data-testid="compare-run-rail"/);
  assert.match(source, /onClick=\{\(\) => handleSetReference\(workout\.id\)\}/);
  assert.match(source, /aria-pressed=\{isReference\}/);
  // Removing a run is offered only while more than two remain.
  assert.match(source, /\{selectedWorkouts\.length > 2 \? \(/);
  assert.match(source, /<BottomSheet open=\{pickerOpen\} onOpenChange=\{setPickerOpen\}/);
  assert.match(source, /onClick=\{\(\) => setPickerOpen\(true\)\}/);
});

test('phone shows one tab at a time; desktop shows everything in a two-column grid', () => {
  assert.match(source, /<div className="lg:hidden">\s*<SegmentedControl\s+ariaLabel=\{t\('Comparison view'\)\}/);
  assert.match(source, /activeTab !== value && 'max-lg:hidden'/);
  assert.match(source, /lg:grid-cols-\[minmax\(0,1fr\)_340px\]/);
  for (const name of ['reps', 'chart', 'trend', 'table']) {
    assert.match(source, new RegExp(`value: '${name}'`));
  }
});

test('the ladder, table and trend are hand-built, RTL and free of tiny text and dropdowns', () => {
  const ladder = read('src/app/components/compare/CompareRepLadder.tsx');
  const table = read('src/app/components/compare/CompareRepTable.tsx');
  const trend = read('src/app/components/compare/CompareTrendCard.tsx');
  const all = ladder + table + trend;

  assert.doesNotMatch(all, /recharts|<select|dir="ltr"/);
  assert.doesNotMatch(all, /text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/);
  assert.match(ladder, /aria-pressed=\{includeEasy\}/);
  assert.match(table, /role="radiogroup" aria-label=\{t\('Table metric'\)\}/);
  // The trend runs oldest at the right edge, like the page.
  assert.match(trend, /const x = \(index: number\) => W - PAD/);
});

test('the chart tab overlays the runs\' streams with a scrubber, readout, align toggle and map dots', () => {
  const chart = read('src/app/components/compare/CompareStreamChart.tsx');
  const map = read('src/app/components/compare/CompareRouteMap.tsx');

  assert.match(source, /useCompareStreams\(athleteEmail, streamIds\)/);
  assert.match(source, /resampleRun\(activityId, stream\.points, aligned \? mainSetStarts\[activityId\] \?\? 0 : 0\)/);
  assert.match(source, /\{streamRuns\.length >= 2 \? \(/);
  // Distance runs from the right edge (RTL); touch drags scrub without blocking the page scroll.
  assert.match(chart, /const x = \(index: number\) => W - PAD_RIGHT/);
  assert.match(chart, /touchAction: 'pan-y'/);
  assert.match(chart, /setPointerCapture/);
  assert.match(chart, /aria-live="polite" data-testid="compare-stream-readout"/);
  assert.match(chart, /describeTimeGap\(run\.grid, reference\.grid, readCell\)/);
  assert.match(chart, /aria-pressed=\{align\}/);
  assert.match(chart, /lazy\(\(\) => import\('\.\/CompareRouteMap'\)\)/);
  assert.doesNotMatch(chart, /recharts|<select|text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]|fontSize=\{(?:[0-9]|1[01])\}/);
  assert.match(map, /marker\.setLngLat\(\[dot\.lon, dot\.lat\]\)/);
});

test('compare wave 3: a run links to its past times and the picker groups same workout / similar runs', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');
  const link = read('src/app/components/compare/CompareWithPastLink.tsx');
  const quick = read('src/app/components/compare/CompareQuickAdd.tsx');
  assert.match(details, /<CompareWithPastLink athleteEmail=\{athleteEmail\} activityId=\{workout\.activityId\} \/>/);
  assert.match(link, /pastRunsCompareIds\(activityId, similar\)/);
  assert.match(source, /<CompareQuickAdd/);
  assert.match(quick, /t\('Same workout'\)/);
  assert.match(read('src/app/api/runcompare.ts'), /\/similar`/);
});

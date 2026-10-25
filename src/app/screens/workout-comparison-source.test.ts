import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutComparison.tsx'), 'utf8');

test('athlete workout comparison uses the imported shared metric configuration everywhere', () => {
  assert.match(source, /import\s*\{[\s\S]*WORKOUT_COMPARISON_METRICS[\s\S]*\}\s*from '\.\.\/utils\/workoutStepMetrics'/);
  assert.match(source, /WORKOUT_COMPARISON_METRICS\.map/);
  assert.match(source, /rowSpan=\{WORKOUT_COMPARISON_METRICS\.length\}/);
  assert.doesNotMatch(source, /\bCOMPARISON_METRICS\b/);
});

test('athlete workout comparison normalizes optional series before rendering rows', () => {
  assert.match(source, /comparison\.lapSeries \?\? \[\]/);
  assert.match(source, /comparison\.stepSeries \?\? \[\]/);
  assert.match(source, /comparison\.splitSeries \?\? \[\]/);
});

test('comparison insights are shown as plain text, never as raw server HTML', () => {
  assert.match(source, /import \{ toPlainText \} from '\.\.\/utils\/plainText'/);
  assert.match(source, /\.map\(\(insight\) => toPlainText\(insight\.text\)\)/);
  assert.doesNotMatch(source, /\{insight\.text\}/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/);
});

test('chips, chart, picker and the Workouts selection share one colour per activityId (Workouts only keeps the selection count)', () => {
  const selector = readFileSync(resolve(process.cwd(), 'src/app/components/WorkoutSelector.tsx'), 'utf8');
  const workouts = readFileSync(resolve(process.cwd(), 'src/app/screens/Workouts.tsx'), 'utf8');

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

test('runs with different structures get a note and lose the per-segment chart and Segments table', () => {
  assert.match(source, /describeComparisonStructure\(comparison\)/);
  assert.match(source, /role="note" data-testid="comparison-structure-note"/);
  assert.match(source, /\{structure\.message\}/);
  assert.match(source, /\{structure\.comparable && hasDifferenceData \? \(\s*<GlassCard as="section" aria-labelledby="compare-difference-title"/);
  assert.match(source, /\{structure\.comparable \? \(\s*<section aria-labelledby="compare-chart-title"/);
  assert.match(source, /\{structure\.comparable && partRows\.length > 0 && \(/);
  // Totals stay: the Summary matrix is not gated on the structure.
  assert.match(source, /\{totalRow && \(\s*<ComparisonMatrix/);
});

test('the comparison selection lives in ?ids= with the legacy state as a fallback', () => {
  const details = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8');

  assert.match(source, /useState<string\[\]>\(\(\) => resolveCompareIds\(location\.search, location\.state\)\)/);
  assert.match(source, /compareSearchFor\(selectedWorkoutIds, location\.search, requestedReferenceId\)/);
  assert.match(source, /\{ replace: true, state: withoutLegacySelection\(location\.state\) \}/);
  // Comparing starts from Progress only; the run page has no "Add to compare".
  assert.doesNotMatch(details, /Add to compare/);
  assert.doesNotMatch(details, /state: \{ selectedWorkoutIds/);
});

test('Compare opens from the Progress screen: a back button to Progress and a suggested pair when empty', () => {
  assert.match(source, /leading=\{<PageBackNavigation fallback=\{\{ to: '\/progress', label: 'Progress' \}\} \/>\}/);
  assert.doesNotMatch(source, /ProgressTabs/);
  assert.match(source, /suggestComparison\(availableWorkouts\)/);
  assert.match(source, /Compare these two/);
});

test('the first run is the reference by default and the verdict card is gone', () => {
  assert.match(source, /pickReferenceId\(selectedWorkoutIds, requestedReferenceId\)/);
  assert.match(source, /parseCompareRef\(location\.search\)/);
  assert.match(source, /<CompareReferenceTable rows=\{summaryRows\}/);
  assert.match(source, /<CompareDifferenceChart points=\{differences\} series=\{otherSeries\}/);
  assert.doesNotMatch(source, /compare-verdict-title|buildCompareVerdict|Quick verdict/);
});

test('A7: one sentence, the difference chart and a short table first; the matrices are folded under "full breakdown"', () => {
  assert.match(source, /buildReferenceSentences\(metricRows, referenceId, referenceDate/);
  assert.match(source, /data-testid="compare-sentence"/);
  assert.match(source, /<CollapsibleCard\s+cardId="compare-full-breakdown"/);
  // The folded card is closed by default (no defaultOpen) and holds the line chart and both matrices.
  assert.doesNotMatch(source, /cardId="compare-full-breakdown"[^>]*defaultOpen/);
  assert.match(source, /<\/CollapsibleCard>/);
  assert.ok(source.indexOf('<CompareDifferenceChart') < source.indexOf('<CollapsibleCard'));
  assert.ok(source.indexOf('<CompareLineChart') > source.indexOf('<CollapsibleCard'));
  assert.ok(source.indexOf('<ComparisonMatrix') > source.indexOf('<CollapsibleCard'));
});

test('A7: the "+" opens the picker as a bottom sheet once two runs are chosen', () => {
  assert.match(source, /<BottomSheet open=\{pickerOpen\} onOpenChange=\{setPickerOpen\}/);
  assert.match(source, /onClick=\{\(\) => setPickerOpen\(true\)\}/);
});

test('the difference chart is hand-built, scrolls inside itself and has a set-as-reference action per run', () => {
  const chart = readFileSync(resolve(process.cwd(), 'src/app/components/compare/CompareDifferenceChart.tsx'), 'utf8');
  const table = readFileSync(resolve(process.cwd(), 'src/app/components/compare/CompareReferenceTable.tsx'), 'utf8');

  assert.doesNotMatch(chart + table, /recharts/);
  // Steps run right to left like the page (warm-up at the right edge); numbers are isolated ltr.
  assert.doesNotMatch(chart, /<div dir="ltr"/);
  assert.match(chart, /overflow-x-auto/);
  assert.match(chart, /role="group" aria-label=\{t\('Difference from the reference run per step or lap'\)\}/);
  assert.doesNotMatch(chart + table, /text-\[(?:[0-9]|1[01])(?:\.\d+)?px\]/);
  assert.doesNotMatch(table, /<select/);
  assert.match(table, /g-pos/);
  assert.match(table, /g-neg/);
});

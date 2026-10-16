import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8');
const helper = readFileSync(resolve(process.cwd(), 'src/app/utils/workoutDetailsPresentation.ts'), 'utf8');
const routes = readFileSync(resolve(process.cwd(), 'src/app/routes.tsx'), 'utf8');
const mainTableSource = source.slice(source.indexOf('data-testid="main-set-table-scroll"'), source.indexOf('function RecordedLaps'));

test('production Workout Details owns the approved V2 analysis surface', () => {
  assert.match(source, /data-testid="workout-details-v2"/);
  assert.match(source, /max-w-\[1520px\]/);
  assert.match(source, /aria-labelledby="main-set-heading"/);
  assert.match(source, /data-layout="v2-main-set"/);
  assert.doesNotMatch(source, /WorkoutDetailsV2Poc/);
});

test('Main Set uses the exact approved five-column comparison', () => {
  const orderedLabels = ["{t('Step')}<", "{t('Planned pace')}<", "{t('Rest')}<", "{t('Actual pace')}<", '>Δ<'];
  let previousIndex = -1;
  for (const label of orderedLabels) {
    const nextIndex = mainTableSource.indexOf(label);
    assert.ok(nextIndex > previousIndex, `${label} should appear in Main Set column order`);
    previousIndex = nextIndex;
  }
  assert.doesNotMatch(source, />Rep<\/th>|>Step<\/th>|>Target<\/th>/);
  assert.match(source, /formatWorkoutSplit\(group\)/);
  assert.match(source, /getPlannedRestLabel\(meaningfulStepGroups, group\)/);
  assert.match(source, /getActualPaceLabel\(group\)/);
  assert.match(source, /getPaceDeltaLabel\(group, isPlannedOnly\)/);
});

test('real production groups drive repeat, non-repeat, pace, and actual mapping', () => {
  assert.match(source, /workout\?\.plannedVsActual\.groups/);
  assert.match(source, /normalizeWorkoutStepType\(group\.intensity\) === 'Run'/);
  assert.match(source, /allMainSetGroups\.map/);
  assert.match(source, /group\.actualLaps\.length > 0/);
  assert.doesNotMatch(source, /formatWorkoutStepActualMetric\(group, '(?:time|hr)'\)/);
  assert.match(helper, /group\.plannedPace > 0/);
  assert.match(helper, /group\.actualSummary\.timeSeconds \/ group\.actualSummary\.distanceKm/);
});

test('missing pace and unreliable mapping degrade to an em dash', () => {
  assert.match(helper, /return '—'/);
  assert.match(source, /!group\.hasActualData \|\| !group\.hasReliableMapping/);
  assert.match(source, /isPlannedOnly \? '—' : <CompactPace label=\{mainSetSummary\.actualLabel\} \/>/);
  assert.match(source, /isPlannedOnly \|\| isLegacyFallback \? '—' : mainSetSummary\.deltaLabel/);
});

test('planned workouts summarize warm-up, rests and cool-down separately', () => {
  assert.match(source, /data-testid="supporting-phases-summary"/);
  assert.match(source, /summarizeSupportingPhases\(supportingStepGroups\)/);
  assert.match(source, /\{!isActualOnly && supportingPhases\.length > 0 \? \(/);
  for (const label of ["{t('Part')}<", "{t('Distance')}<", "{t('Duration')}<", "{t('Avg pace')}<"]) {
    assert.ok(source.includes(label), label);
  }
  assert.doesNotMatch(source, /Other distance|Other duration|Other avg pace|other-workout-summary/);
  assert.doesNotMatch(source, /<details|<summary/);
});

test('an unplanned run shows only the Activity detail table', () => {
  assert.match(source, /\{isActualOnly \? <RecordedLaps workout=\{workout\} grades=\{lapGradeMap\} \/>/);
  assert.match(source, /isActualOnly \? t\('Activity detail'\) : t\('Main set'\)/);
});

test('Main Set is directly visible without section disclosures', () => {
  assert.match(source, /<section ref=\{plannedVsActualRef\}[\s\S]*?aria-labelledby="main-set-heading"/);
  assert.doesNotMatch(source, /Main Set[\s\S]*?<details|supporting-phases-summary[\s\S]*?<details/);
});

test('Main Set Actual pace cell contains pace only while lap detail metrics remain available', () => {
  assert.match(mainTableSource, /<td className="whitespace-nowrap[^>]+>\{getActualPaceLabel\(group\)\}<\/td>/);
  assert.doesNotMatch(mainTableSource, /formatWorkoutStepActualMetric\(group, '(?:distance|duration)'\)|getActualHeartRateLabel\(group\)/);
  assert.match(source, /function LapDetails/);
  assert.match(source, /formatWorkoutLapDuration\(lap\)/);
  assert.match(source, /formatDistanceValue\(lap\.distanceKm\)/);
  assert.match(source, /lap\.avgHr/);
});

test('header summary remains one row and omits the planned origin subtitle', () => {
  assert.match(source, /data-testid="workout-summary-metrics"/);
  assert.match(source, /grid grid-cols-3/);
  for (const label of ['Distance', 'Duration']) {
    assert.match(source, new RegExp(`\\{t\\('${label}'\\)\\}<`));
  }
  // The header pace is the whole-run Avg pace, under the shared label (utils/paceMetrics).
  assert.match(source, /<dt className="g-label">\{t\(AVG_PACE_LABEL\)\}<\/dt><dd className="m-0 g-mid g-num whitespace-nowrap">\{formatAvgPace\(workout\.avgPace\)\}<\/dd>/);
  assert.doesNotMatch(source, /Run Avg Pace/);
  assert.match(source, /workoutOrigin === 'garmin' \? <>[\s\S]*?getRunOriginLabel\(workoutOrigin\)[\s\S]*?<\/\> : null/);
  assert.doesNotMatch(source, /workoutOrigin === 'planned' \?[\s\S]*?getRunOriginLabel/);
});

test('Main Set summary explicitly labels distance-weighted planned and actual averages', () => {
  assert.match(source, /\{t\('Planned avg'\)\}<\/dt>/);
  assert.match(source, /\{t\('Actual avg'\)\}<\/dt>/);
  assert.match(source, /summarizeMainSetPaces\(allMainSetGroups, \{ oneSided: oneSidedTargets \}\)/);
  assert.match(helper, /plannedWeightedSeconds \+= plannedPace \* plannedDistance/);
  assert.match(helper, /actualTimeSeconds \+= group\.actualSummary\.timeSeconds/);
  assert.match(helper, /actualTimeSeconds \/ actualDistanceKm/);
});

test('lap expansion remains available while filters, chart, and pagination stay removed', () => {
  assert.doesNotMatch(source, /data-testid="workout-step-type-filter"/);
  assert.doesNotMatch(source, /<ViewToggle|<ChartPaginationControls|<BarChart/);
  assert.match(source, /data-testid=\{`workout-step-expand-\$\{group\.stepIndex\}`\}/);
  // D2 adds an optional Status column (compliance result per step), so the lap row spans it too.
  assert.match(source, /<td colSpan=\{hasComplianceSteps \? 6 : 5\}/);
});

test('actual-only and legacy compatibility remain explicit', () => {
  assert.match(source, /comparisonMode === 'actual_only'/);
  assert.match(source, /<RecordedLaps workout=\{workout\}/);
  assert.match(source, /data-testid="recorded-laps-table"/);
  assert.match(source, /comparisonMode === 'legacy_fallback'/);
  assert.match(source, /Reliable step-to-lap linkage is missing/);
  assert.match(source, /comparisonMode === 'planned_only'/);
});

test('approved removals stay absent from production analysis UI', () => {
  assert.doesNotMatch(source, /VDOT pace/);
  assert.doesNotMatch(source, /Recovery 1:00/);
  assert.doesNotMatch(source, /Completed 10 \/ 10|Completed<\/dt>/);
  assert.doesNotMatch(source, /Planned workout compared with the athlete’s recorded run/);
  assert.doesNotMatch(source, /10 splits/);
  assert.doesNotMatch(source, /🎯|smiley|score/i);
});

test('mobile overflow is contained and the obsolete POC route is removed', () => {
  assert.match(source, /overflow-x-hidden/);
  assert.match(source, /data-testid="main-set-table-scroll"/);
  assert.match(source, /hidden w-full overflow-x-hidden sm:block sm:overflow-x-auto/);
  assert.match(source, /w-full table-fixed border-collapse sm:min-w-\[680px\]/);
  assert.doesNotMatch(source, /className="w-full min-w-\[680px\]/);
  assert.match(source, /sm:hidden">\{t\('Plan'\)\}<\/span>/);
  assert.match(source, /sm:hidden">\{t\('Actual'\)\}<\/span>/);
  assert.match(source, /py-3 text-xs [^\n]+sm:text-base/);
  assert.doesNotMatch(routes, /\/dev\/workout-details-v2|WorkoutDetailsV2Poc/);
});

test('one-minute lap durations retain the non-zero duration resolver', () => {
  assert.match(source, /function formatWorkoutLapDuration/);
  assert.match(source, /lap\.timeSeconds > 0/);
  assert.match(source, /source !== '00:00'/);
});

test('planned pace shows the target range and the delta is judged against that range', () => {
  assert.match(source, /formatPaceRange\(target\.fastestSeconds, target\.slowestSeconds\)/);
  assert.match(source, /evaluatePaceAgainstTarget\(getActualPaceSecondsForDisplay\(group\), getPlannedPaceRange\(group\)\)/);
  assert.match(source, /<PaceDeltaValue delta=\{delta\} \/>/);
});

test('delta status uses its own palette and never relies on color alone', () => {
  for (const token of ['text-status-on-target', 'text-status-slow', 'text-status-fast']) {
    assert.match(source, new RegExp(token));
  }
  assert.doesNotMatch(mainTableSource, /text-(?:emerald|green|red|rose)-\d+/);
  assert.match(source, /<span className="sr-only">\{delta\.description\}<\/span>/);
  assert.match(source, /data-testid="pace-target-legend"/);
  const theme = readFileSync(resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');
  for (const token of ['--color-status-on-target', '--color-status-slow', '--color-status-fast']) {
    assert.match(theme, new RegExp(token));
  }
});

test('easy (one-sided) steps show their target as a range and never call slower a problem', () => {
  assert.match(source, /const oneSidedTargets = useMemo\(\(\) => indexOneSidedPaceTargets\(workout\?\.compliance\?\.steps\), \[workout\]\);/);
  assert.match(source, /describeComplianceStepDelta\(complianceStep\)/);
  assert.equal(source.match(/const delta = getStepDelta\(/g)?.length, 2); // desktop row and mobile card share the backend delta
  assert.match(source, /\?\? \(easy \? getEasyPaceDeltaLabel\(group, isPlannedOnly, easy\) : getPaceDeltaLabel\(group, isPlannedOnly\)\)/);
  assert.match(source, /describeOneSidedPaceDelta\(evaluateOneSidedPace\(getActualPaceSecondsForDisplay\(group\), easy\.range, easy\.tolerance\)\)/);
  assert.match(source, /\{easy \? <EasyTargetLabel easy=\{easy\} \/> : getPlannedPaceLabel\(group\)\}/);
  assert.match(source, /<PaceTargetLegend hasEasySteps=\{hasEasyMainSetSteps\} \/>/);
  assert.match(source, /t\('Easy steps: \{text\}', \{ text: t\(EASY_SLOWER_IS_FINE\)\.toLowerCase\(\) \}\)/);
});

test('phone portrait shows one stacked card per main-set step instead of the five-column table', () => {
  assert.match(source, /<MainSetStepCards groups=\{allMainSetGroups\}/);
  const cards = source.slice(source.indexOf('function MainSetStepCards'), source.indexOf('function formatStartTime'));
  assert.match(cards, /className="m-0 mt-4 flex list-none flex-col gap-2\.5 p-0 sm:hidden" data-testid="main-set-step-cards"/);
  // Plan, actual and delta are separate labelled cells; the rest shows on its own line; laps expand under the card.
  assert.match(cards, /t\('Plan'\)[\s\S]*?t\('Actual'\)[\s\S]*?Δ/);
  assert.match(cards, /getPlannedRestLabel\(allGroups, group\)/);
  assert.match(cards, /<LapDetails group=\{group\} grades=\{lapGrades\} \/>/);
  assert.match(cards, /aria-expanded=\{expanded\}/);
  assert.match(cards, /min-h-11/);
  // No fixed percentage widths or forced no-wrap on the narrow layout.
  assert.doesNotMatch(cards, /table-fixed|w-\[\d+%\]|whitespace-nowrap/);
  // The desktop table is hidden below sm and the summary row may wrap its labels.
  assert.match(source, /className="mt-2 hidden w-full overflow-x-hidden sm:block sm:overflow-x-auto" data-testid="main-set-table-scroll"/);
  assert.match(source, /data-testid="main-set-summary"/);
  assert.doesNotMatch(source, /<dt className="g-label whitespace-nowrap">\{t\('(?:Planned|Actual) avg'\)/);
});

test('lap tables add a grade column only when the stream gave one', () => {
  assert.match(source, /function hasAnyLapGrade/);
  assert.match(source, /\{showGrade \? <th>\{t\('Grade %'\)\}<\/th> : null\}/);
  assert.match(source, /lapGrades\(workout\.laps, buildAltitudeProfile\(streamState\.stream\.points\)\)/);
  assert.match(source, /useWorkoutStream\(athleteEmail, id\)/);
});

test('the stream chart gets the plan overlay built from lap boundaries', () => {
  assert.match(source, /buildPlanSpans\(workout\.laps, meaningfulStepGroups, inputs\)/);
  assert.match(source, /<WorkoutStreamsSection state=\{streamState\} onRetry=\{retryStream\} plan=\{planSpans\} \/>/);
});

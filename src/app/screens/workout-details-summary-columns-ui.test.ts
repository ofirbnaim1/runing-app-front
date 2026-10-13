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
  const orderedLabels = ['>Split<', '>Planned pace<', '>Rest<', '>Actual pace<', '>Δ<'];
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
  assert.match(source, /pagedMainSetGroups\.map/);
  assert.match(source, /group\.actualLaps\.length > 0/);
  assert.match(source, /formatWorkoutStepActualMetric\(group, 'distance'\)/);
  assert.match(source, /formatWorkoutStepActualMetric\(group, 'duration'\)/);
  assert.match(source, /getActualHeartRateLabel\(group\)/);
  assert.doesNotMatch(source, /formatWorkoutStepActualMetric\(group, '(?:time|hr)'\)/);
  assert.match(helper, /group\.plannedPace > 0/);
  assert.match(helper, /group\.actualSummary\.timeSeconds \/ group\.actualSummary\.distanceKm/);
});

test('missing pace and unreliable mapping degrade to an em dash', () => {
  assert.match(helper, /return '—'/);
  assert.match(source, /!group\.hasActualData \|\| !group\.hasReliableMapping/);
  assert.match(source, /isPlannedOnly \? '—' : mainSetSummary\.actualLabel/);
  assert.match(source, /isPlannedOnly \|\| isLegacyFallback \? '—' : mainSetSummary\.deltaLabel/);
});

test('supporting parts remain accessible below Main Set', () => {
  assert.match(source, /data-testid="supporting-workout-parts"/);
  assert.doesNotMatch(source, /<details|<summary/);
  assert.doesNotMatch(source, /supportingOpen|open=\{supportingOpen\}/);
  for (const label of ['Warmup', 'Recovery', 'Cooldown', 'Extra running', 'Extra KM', 'Not planned']) {
    assert.match(source, new RegExp(label));
  }
  assert.match(source, /data-testid="workout-extra-expand"/);
  assert.match(source, /data-testid="workout-extra-laps"/);
});

test('Main Set and supporting sections are directly visible without section disclosures', () => {
  assert.match(source, /<section ref=\{plannedVsActualRef\}[\s\S]*?aria-labelledby="main-set-heading"/);
  assert.match(source, /<SupportingParts groups=\{supportingStepGroups\}/);
  assert.doesNotMatch(source, /Main Set[\s\S]*?<details|supporting-workout-parts[\s\S]*?<details/);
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
  for (const label of ['Distance', 'Duration', 'Run Avg Pace']) {
    assert.match(source, new RegExp(`>${label}<`));
  }
  assert.match(source, /workoutOrigin === 'garmin' \? <>[\s\S]*?getRunOriginLabel\(workoutOrigin\)[\s\S]*?<\/\> : null/);
  assert.doesNotMatch(source, /workoutOrigin === 'planned' \?[\s\S]*?getRunOriginLabel/);
});

test('Main Set summary explicitly labels distance-weighted planned and actual averages', () => {
  assert.match(source, />Planned avg<\/dt>/);
  assert.match(source, />Actual avg<\/dt>/);
  assert.match(source, /summarizeMainSetPaces\(allMainSetGroups\)/);
  assert.match(helper, /plannedWeightedSeconds \+= plannedPace \* plannedDistance/);
  assert.match(helper, /actualTimeSeconds \+= group\.actualSummary\.timeSeconds/);
  assert.match(helper, /actualTimeSeconds \/ actualDistanceKm/);
});

test('filters, chart, pagination, and lap expansion remain available', () => {
  assert.match(source, /data-testid="workout-step-type-filter"/);
  for (const filter of ['All', 'Warmup', 'Run', 'Recovery', 'Cooldown', 'Rest', 'Extra KM', 'Not planned']) {
    assert.match(source, new RegExp(`['"]${filter}['"]`));
  }
  assert.match(source, /<ViewToggle view=\{stepsView\}/);
  assert.match(source, /<ChartPaginationControls/);
  assert.match(source, /data-testid=\{`workout-step-expand-\$\{group\.stepIndex\}`\}/);
  assert.match(source, /<td colSpan=\{5\}/);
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
  assert.match(source, /overflow-x-hidden sm:overflow-x-auto/);
  assert.match(source, /w-full table-fixed border-collapse sm:min-w-\[680px\]/);
  assert.doesNotMatch(source, /className="w-full min-w-\[680px\]/);
  assert.match(source, /sm:hidden">Plan<\/span>/);
  assert.match(source, /sm:hidden">Actual<\/span>/);
  assert.match(source, /text-\[11px\][^\n]+sm:text-base/);
  assert.doesNotMatch(routes, /\/dev\/workout-details-v2|WorkoutDetailsV2Poc/);
});

test('one-minute lap durations retain the non-zero duration resolver', () => {
  assert.match(source, /function formatWorkoutLapDuration/);
  assert.match(source, /lap\.timeSeconds > 0/);
  assert.match(source, /source !== '00:00'/);
});

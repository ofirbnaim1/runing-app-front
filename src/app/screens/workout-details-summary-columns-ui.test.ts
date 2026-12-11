import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8');
const card = readFileSync(resolve(process.cwd(), 'src/app/components/workouts/PlannedVsActualCard.tsx'), 'utf8');
const summary = readFileSync(resolve(process.cwd(), 'src/app/utils/plannedVsActualSummary.ts'), 'utf8');
const helper = readFileSync(resolve(process.cwd(), 'src/app/utils/workoutDetailsPresentation.ts'), 'utf8');
const routes = readFileSync(resolve(process.cwd(), 'src/app/routes.tsx'), 'utf8');
const tableSource = card.slice(card.indexOf('function StepTable'), card.indexOf('export type PlannedVsActualCardProps'));

test('production Workout Details owns the approved V2 analysis surface', () => {
  assert.match(source, /data-testid="workout-details-v2"/);
  assert.match(source, /max-w-\[1520px\]/);
  assert.match(card, /aria-labelledby="planned-vs-actual-heading"/);
  assert.match(card, /data-layout="v2-main-set"/);
  assert.doesNotMatch(source, /WorkoutDetailsV2Poc/);
});

test('the summary comes first: the run summary card, then the one planned-vs-actual card, in the side column', () => {
  assert.ok(source.indexOf('<PlannedVsActualCard') > source.indexOf('<PageHeader'));
  assert.ok(source.indexOf('<PlannedVsActualCard') > source.indexOf('<RunSummaryCard'));
  assert.ok(source.indexOf('<RunSummaryCard') > 0);
  assert.match(source, /<PlannedVsActualCard[\s\S]*?hideTiles/);
  assert.doesNotMatch(source, /MainSetStepCards|main-set-summary|main-set-step-cards|summarizeMainSetPaces|mainSetTitle|PaceTargetLegend/);
  assert.match(source, /sectionRef=\{plannedVsActualRef\}/);
  assert.match(card, /id="planned-vs-actual"/);
});

test('the score appears once: the header accuracy tags and the duplicate compliance tiles are gone from the screen', () => {
  assert.doesNotMatch(source, /Pace accuracy|Distance accuracy|AccuracyInfoPopover|<Ring|<ProgressBar|Compliance details/);
  assert.match(card, /<Ring value=\{percent\}/);
  assert.match(card, /t\('Pace accuracy \{percent\}%'/);
  assert.match(card, /<AccuracyInfoPopover \/>/);
});

test('the step table keeps the column order: step, target, actual, deviation, then HR and time on desktop', () => {
  const orderedLabels = ["{t('Step')}<", "{t('Target')}<", "{t('Actual')}<", "{t('Deviation from target')}<", "{t('HR')}<", "{t('Duration')}<"];
  let previousIndex = -1;
  for (const label of orderedLabels) {
    const nextIndex = tableSource.indexOf(label);
    assert.ok(nextIndex > previousIndex, `${label} should appear in column order`);
    previousIndex = nextIndex;
  }
  assert.match(tableSource, /hidden w-\[10%\] px-1 py-2 text-start md:table-cell/);
  assert.match(tableSource, /<span>\{t\('Slow'\)\}<\/span><span>\{t\('Fast'\)\}<\/span>/);
});

test('the table is an expandable detail under the card, closed until asked for', () => {
  assert.match(card, /defaultOpen = false/);
  assert.match(card, /useState\(defaultOpen\)/);
  assert.match(card, /aria-expanded=\{open\}/);
  assert.match(card, /\{t\('Step breakdown'\)\}/);
  assert.match(card, /data-testid="planned-vs-actual-steps-toggle"/);
});

test('real production groups drive repeat, non-repeat, pace, and actual mapping', () => {
  assert.match(source, /workout\?\.plannedVsActual\.groups/);
  assert.match(source, /group\.actualLaps\.length > 0/);
  assert.match(summary, /normalizeWorkoutStepType\(group\.intensity\)/);
  assert.match(summary, /getActualPaceSecondsForDisplay\(group\)/);
  assert.match(summary, /complianceSteps\.get\(group\.stepIndex\)/);
  assert.doesNotMatch(source, /formatWorkoutStepActualMetric\(group, '(?:time|hr)'\)/);
  assert.match(helper, /group\.plannedPace > 0/);
  assert.match(helper, /lapSeconds\(group\.actualSummary\) \/ group\.actualSummary\.distanceKm/);
});

test('missing pace and unreliable mapping degrade to an em dash', () => {
  assert.match(helper, /return '—'/);
  assert.match(summary, /!group\.hasActualData \|\| group\.hasReliableMapping === false/);
  assert.match(card, /actual \? ltr\(actual\) : '—'/);
  assert.match(card, /target \? ltr\(target\) : '—'/);
});

test('planned workouts summarize warm-up, rests and cool-down separately', () => {
  assert.match(source, /data-testid="supporting-phases-summary"/);
  assert.match(source, /summarizeSupportingPhases\(/);
  assert.match(source, /\{!isActualOnly && supportingPhases\.length > 0 \? \(/);
  for (const label of ["{t('Part')}<", "{t('Distance')}<", "{t('Duration')}<", "{t('Avg pace')}<"]) {
    assert.ok(source.includes(label), label);
  }
  assert.doesNotMatch(source, /Other distance|Other duration|Other avg pace|other-workout-summary/);
  assert.doesNotMatch(source, /<details|<summary/);
});

test('an unplanned run shows only the Activity detail table and no planned-vs-actual card', () => {
  // Laps and km live in one folded card (2026-10-20), like the planned run's segments card.
  const activityCard = readFileSync(resolve(process.cwd(), 'src/app/components/workouts/ActivitySegmentsCard.tsx'), 'utf8');
  assert.match(source, /<ActivitySegmentsCard[\s\S]*?lapsRepeatSplits=\{lapsRepeatSplits\}[\s\S]*?grades=\{lapGradeMap\}/);
  assert.match(activityCard, /data-testid="activity-detail-section"/);
  assert.match(activityCard, /t\('Activity detail'\)/);
  assert.match(activityCard, /aria-expanded=\{cardOpen\}/);
  assert.match(source, /hideSplits=\{isActualOnly\}/);
  assert.match(source, /\{isActualOnly \? null : meaningfulStepGroups\.length > 0 \? \(\s*<PlannedVsActualCard/);
});

test('the card is directly visible without a section disclosure around it', () => {
  assert.match(card, /<section ref=\{sectionRef\} id="planned-vs-actual"/);
});

test('the Actual cell contains pace only while lap detail metrics remain available', () => {
  assert.doesNotMatch(tableSource, /formatWorkoutStepActualMetric\(group, '(?:distance|duration)'\)|getActualHeartRateLabel\(group\)/);
  assert.match(source, /function LapDetails/);
  assert.match(source, /formatWorkoutLapDuration\(lap\)/);
  assert.match(source, /formatDistanceValue\(lap\.distanceKm\)/);
  assert.match(source, /lap\.avgHr/);
});

test('the run summary card leads the page and the subtitle omits the planned origin', () => {
  // Owner 2026-12-11: the numbers live in the run summary card, first under the anchors, for every run.
  assert.ok(source.indexOf('<RunSummaryCard') > source.indexOf('<ActivityAnchorBar'));
  assert.ok(source.indexOf('<RunSummaryCard') < source.indexOf('<WorkoutReviewLayout'));
  assert.match(source, /<RunSummaryCard\s+id=\{ACTIVITY_SECTION_IDS\.summary\}/);
  // The pace is the whole-run Avg pace, under the shared label (utils/paceMetrics).
  assert.match(source, /avgPace=\{formatAvgPace\(workout\.avgPace\)\}/);
  assert.doesNotMatch(source, /Run Avg Pace/);
  // The sport word already says "Run"; the subtitle never repeats the origin after it.
  assert.doesNotMatch(source, /getRunOriginLabel/);
});

test('the card shows three metric tiles in one row: distance, pace in reps and average heart rate', () => {
  assert.match(card, /className="grid grid-cols-3 gap-2 sm:gap-3" data-testid="planned-vs-actual-tiles"/);
  for (const id of ['pva-tile-distance', 'pva-tile-rep-pace', 'pva-tile-hr']) assert.match(card, new RegExp(id));
  assert.match(card, /t\('plan \{km\} km'/);
  assert.match(card, /t\('target \{range\}'/);
  assert.match(card, /summarizeRepPace\(blocks\)/);
  assert.match(card, /summarizeReps\(blocks\)/);
});

test('the score comes from the backend and is never recomputed in the browser', () => {
  assert.match(card, /complianceView\?\.percent/);
  assert.doesNotMatch(card + summary, /computeCompliance|calculateScore/i);
  assert.match(summary, /describeComplianceResult/);
});

test('lap expansion remains available while filters, chart, and pagination stay removed', () => {
  assert.doesNotMatch(source, /data-testid="workout-step-type-filter"/);
  assert.doesNotMatch(source, /<ViewToggle|<ChartPaginationControls|<BarChart/);
  assert.match(tableSource, /data-testid=\{`workout-step-expand-\$\{block\.stepIndex\}`\}/);
  assert.match(tableSource, /<td colSpan=\{6\}/);
  assert.match(source, /renderStepLaps=\{\(stepIndex\) =>/);
  assert.match(source, /<LapDetails group=\{group\} grades=\{lapGradeMap\} \/>/);
});

test('actual-only and legacy compatibility remain explicit', () => {
  assert.match(source, /comparisonMode === 'actual_only'/);
  assert.match(source, /<ActivitySegmentsCard/);
  assert.match(source, /comparisonMode === 'legacy_fallback'/);
  assert.match(card, /Reliable step-to-lap linkage is missing/);
  assert.match(source, /comparisonMode === 'planned_only'/);
  assert.match(source, /mode=\{isPlannedOnly \? 'planned_only' : isLegacyFallback \? 'legacy_fallback' : 'full'\}/);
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
  // overflow-x-clip (not hidden) so the sticky anchor bar still sticks.
  assert.match(source, /overflow-x-clip/);
  assert.match(card, /data-testid="main-set-table-scroll"/);
  assert.match(card, /w-full table-fixed border-collapse/);
  assert.doesNotMatch(card, /min-w-\[680px\]/);
  assert.doesNotMatch(routes, /\/dev\/workout-details-v2|WorkoutDetailsV2Poc/);
});

test('one-minute lap durations retain the non-zero duration resolver', () => {
  const lapFormat = readFileSync(resolve(process.cwd(), 'src/app/utils/lapFormat.ts'), 'utf8');
  assert.match(lapFormat, /function formatWorkoutLapDuration/);
  assert.match(lapFormat, /lap\.timeSeconds > 0/);
  assert.match(lapFormat, /source !== '00:00'/);
});

test('targets show the range and the judgement comes from the backend step result', () => {
  assert.match(summary, /getPlannedPaceRange\(group\)/);
  assert.match(summary, /getOneSidedPaceTarget\(step\)/);
  assert.match(summary, /nothing invents a threshold/i);
  assert.match(card, /`\$\{fast\}–\$\{slow\}`/);
});

test('status never relies on color alone: dashed vs solid, a dot, a spoken status and a signed value', () => {
  assert.match(card, /border-dashed/);
  assert.match(card, /<span className="sr-only">, \{statusWord\(block\)\}<\/span>/);
  assert.match(card, /'aria-label': blockSpoken\(block\)/);
  assert.match(card, /formatSignedSeconds\(block\.deviation\)/);
  for (const token of ['--g-actual', '--g-partial', '--g-missed', '--g-planned', '--g-fast', '--g-slow']) assert.ok(card.includes(`var(${token})`), token);
  const theme = readFileSync(resolve(process.cwd(), 'src/styles/theme.css'), 'utf8');
  for (const token of ['--color-status-on-target', '--color-status-slow', '--color-status-fast']) {
    assert.match(theme, new RegExp(token));
  }
});

test('easy (one-sided) steps show their target as a range and never call slower a problem', () => {
  assert.match(source, /complianceSteps=\{complianceSteps\}/);
  assert.match(summary, /oneSided: easy != null/);
  assert.match(card, /block\.oneSided \? `\$\{t\('Easy'\)\} · \$\{withUnit\}`/);
  assert.match(summary, /describeComplianceResult/);
});

test('the strip is accessible and keyboard operable, hand-built and RTL-safe', () => {
  // Blocks follow the page direction: warm-up at the right edge, cool-down at the left.
  assert.match(card, /<div className="min-w-0" role="group" aria-label=\{t\('Workout structure:/);
  // Pace axis at the start edge; the plot sits after its gutter.
  assert.match(card, /<div ref=\{boxRef\} className=\{`relative flex h-full items-end \$\{scale \? 'ms-11' : ''\}`\}/);
  assert.match(card, /onFocus: \(\) => setSelectedKey\(block\.key\)/);
  assert.match(card, /onMouseEnter: \(\) => setSelectedKey\(block\.key\)/);
  assert.match(card, /aria-live="polite"/);
  assert.match(card, /data-testid="step-strip-legend"/);
  assert.doesNotMatch(card, /recharts/);
  assert.doesNotMatch(card, /text-\[(9|10|11)px\]/);
  assert.doesNotMatch(card, /<select/);
});

test('lap tables add a grade column only when the stream gave one', () => {
  assert.match(source, /function hasAnyLapGrade/);
  assert.match(source, /\{showGrade \? <th>\{t\('Grade %'\)\}<\/th> : null\}/);
  assert.match(source, /lapGrades\(workout\.laps, buildAltitudeProfile\(streamState\.stream\.points\)\)/);
  assert.match(source, /useWorkoutStream\(athleteEmail, id\)/);
});

test('the stream chart gets the plan overlay built from lap boundaries', () => {
  assert.match(source, /buildPlanSpans\(workout\.laps, meaningfulStepGroups, inputs\)/);
  assert.match(source, /<WorkoutStreamsSection state=\{streamState\} onRetry=\{retryStream\} plan=\{planSpans\} progression=\{.*?\} \/>/);
});

test('planned vs actual is shown once: no second pace-by-step chart beside the card', () => {
  assert.doesNotMatch(source, /<PaceByStepChart/);
  assert.match(source, /<PlannedVsActualCard/);
  assert.match(source, /data-testid="workout-details-main"/);
});

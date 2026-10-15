import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Workouts keeps compare plus separate from the chevron expansion control', () => {
  const source = read('src/app/screens/Workouts.tsx');
  assert.match(source, /aria-label=\{isSelected \? 'Added to compare' : 'Add to compare'\}/);
  assert.match(source, /addToCompare\(workout\.activityId!\)/);
  assert.match(source, /aria-label=\{expanded \? 'Collapse workout details' : 'Expand workout details'\}/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /toggleWorkoutDetails\(workout\)/);
  assert.match(source, /ChevronUp/);
  assert.match(source, /ChevronDown/);
});

test('row actions keep chevron left and reserve the right-side plus position', () => {
  const source = read('src/app/screens/Workouts.tsx');
  const actions = source.match(/<div className="flex items-center justify-center gap-1\.5">[\s\S]*?<\/div>/)?.[0] ?? '';
  const chevronIndex = actions.indexOf("aria-label={expanded ? 'Collapse workout details' : 'Expand workout details'}");
  const plusIndex = actions.indexOf("aria-label={isSelected ? 'Added to compare' : 'Add to compare'}");

  assert.ok(chevronIndex >= 0 && plusIndex > chevronIndex);
  assert.match(actions, /data-workout-action-placeholder/);
  // Glass: the placeholder matches the 44px g-icon-btn tap target.
  assert.match(actions, /<span aria-hidden="true" data-workout-action-placeholder className="h-11 w-11 shrink-0" \/>/);
  assert.doesNotMatch(actions, /data-workout-action-placeholder[^>]*(tabIndex|onClick|role="button")/);
});

test('planned details lazy-load only after expansion and render existing resolved step structure', () => {
  const source = read('src/app/screens/Workouts.tsx');
  const presentation = read('src/app/components/planning/AssignedWorkoutPresentation.tsx');
  assert.match(source, /const toggleWorkoutDetails = async/);
  assert.match(source, /getAthletePlannedWorkoutDetail\(workout\.assignedWorkoutId/);
  assert.match(source, /Loading workout details…/);
  assert.match(source, /Could not load workout details\. Please try again\./);
  assert.match(source, /<AssignedWorkoutInlineDetails workout=\{details\}/);
  assert.match(presentation, /buildAthleteWorkoutStepItems\(workout\.resolvedSteps \?\? \[\]\)/);
  assert.match(presentation, /AthleteWorkoutStepCard/);
});

test('Garmin-only expansion uses explanatory copy without fetching or inventing steps', () => {
  const source = read('src/app/screens/Workouts.tsx');
  assert.match(source, /if \(workout\.origin === 'garmin'/);
  assert.match(source, /No planned workout details\. This run was imported from Garmin\./);
  // Glass: status comes from executionStatus; without it the Garmin-only label is the fallback badge.
  assert.match(source, /workout\.origin === 'garmin' \? getRunOriginLabel\(workout\.origin\)/);
});

test('expanded rows are nested without changing the sorted row sequence', () => {
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');
  assert.match(overview, /sortedRows\.map/);
  assert.match(overview, /isRowExpanded\?\.\(row\)/);
  assert.match(overview, /renderExpandedRow\(row\)/);
  assert.match(overview, /colSpan=\{\(renderRowActions \? 7 : 6\) \+ \(showRunAveragePace \? 1 : 0\) \+ \(showAverageHeartRate \? 1 : 0\)\}/);
});

test('athlete workouts list shows Avg pace in the row and Run pace only in the expanded view', () => {
  const source = read('src/app/screens/Workouts.tsx');
  const contracts = read('src/app/api/contracts.ts');
  const cardType = read('src/app/screens/workoutCardTypes.ts');
  const metrics = read('src/app/components/workouts/workout-overview-metrics.ts');
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');

  // Glass card list: the row shows Avg pace like Home; Run pace (run steps only) goes through the shared helper.
  assert.match(source, /const pace = showMetrics \? formatAvgPace\(workout\.avgPace\) : EMPTY_METRIC;/);
  assert.match(source, /const runPace = formatWorkoutOverviewRunPace\(\{ hasActualMetrics: showMetrics, actualRunAvgPaceSecondsPerKm: workout\.actualRunAvgPaceSecondsPerKm \}\)/);
  assert.match(source, /label=\{AVG_PACE_LABEL\} value=\{pace\}/);
  assert.match(source, /\{runPace !== EMPTY_METRIC \? <StatTile variant="none" size="sm" label=\{RUN_PACE_LABEL\} value=\{runPace\} \/> : null\}/);
  assert.match(source, /actualRunAvgPaceSecondsPerKm: completed\.actualRunAvgPaceSecondsPerKm \?\? null/);
  assert.match(source, /actualRunAvgPaceSecondsPerKm: workout\.actualRunAvgPaceSecondsPerKm \?\? null/);
  assert.match(contracts, /actualRunAvgPaceSecondsPerKm\?: number \| null/);
  assert.match(cardType, /actualRunAvgPaceSecondsPerKm: number \| null/);
  assert.match(metrics, /const paceSeconds = row\.actualRunAvgPaceSecondsPerKm/);
  assert.doesNotMatch(metrics, /row\.avgPace|actualRunDurationSeconds\s*\/|durationSeconds\s*\/\s*distanceKm/);
  assert.match(source, /navigate\(`\/workout\/\$\{workout\.activityId\}`/);
  for (const header of ['Date', 'Workout', 'Status', 'Distance', 'Time', 'Avg HR']) {
    assert.match(overview, new RegExp(`>${header}<`));
  }
  assert.match(overview, /<SortHeader sort="pace">\{AVG_PACE_LABEL\}<\/SortHeader>/);
  assert.match(overview, /<SortHeader sort="runPace">\{RUN_PACE_LABEL\}<\/SortHeader>/);
  assert.match(overview, /overflow-x-auto/);
  assert.match(overview, /showRunAveragePace \? 'min-w-\[800px\]'/);
  // The Glass list shows avg HR in the expanded row instead of the shared table component.
  assert.match(source, /label="Avg HR" value=\{workout\.avgHr && workout\.avgHr > 0/);
  assert.match(overview, /formatWorkoutOverviewHeartRate\(row\)/);
});

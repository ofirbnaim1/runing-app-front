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
  assert.match(actions, /<span aria-hidden="true" data-workout-action-placeholder className="h-7 w-7 shrink-0" \/>/);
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
  assert.match(source, /statusLabel: workout\.origin === 'garmin'/);
  assert.match(source, /showOrigin: false/);
});

test('expanded rows are nested without changing the sorted row sequence', () => {
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');
  assert.match(overview, /sortedRows\.map/);
  assert.match(overview, /isRowExpanded\?\.\(row\)/);
  assert.match(overview, /renderExpandedRow\(row\)/);
  assert.match(overview, /colSpan=\{\(renderRowActions \? 7 : 6\) \+ \(showRunAveragePace \? 1 : 0\) \+ \(showAverageHeartRate \? 1 : 0\)\}/);
});

test('athlete workouts table shows canonical Run Avg Pace without fallbacks or layout replacement', () => {
  const source = read('src/app/screens/Workouts.tsx');
  const contracts = read('src/app/api/contracts.ts');
  const cardType = read('src/app/screens/workoutCardTypes.ts');
  const metrics = read('src/app/components/workouts/workout-overview-metrics.ts');
  const overview = read('src/app/components/workouts/WorkoutOverviewList.tsx');

  assert.match(source, /<WorkoutOverviewList\s+showRunAveragePace/);
  assert.match(source, /actualRunAvgPaceSecondsPerKm: completed\.actualRunAvgPaceSecondsPerKm \?\? null/);
  assert.match(source, /actualRunAvgPaceSecondsPerKm: workout\.actualRunAvgPaceSecondsPerKm \?\? null/);
  assert.match(contracts, /actualRunAvgPaceSecondsPerKm\?: number \| null/);
  assert.match(cardType, /actualRunAvgPaceSecondsPerKm: number \| null/);
  assert.match(metrics, /const paceSeconds = row\.actualRunAvgPaceSecondsPerKm/);
  assert.doesNotMatch(metrics, /row\.avgPace|actualRunDurationSeconds\s*\/|durationSeconds\s*\/\s*distanceKm/);
  assert.match(source, /navigate\(`\/workout\/\$\{workout\.activityId\}`/);
  for (const header of ['Date', 'Workout', 'Status', 'Distance', 'Time', 'Avg Pace', 'Run Avg Pace', 'Avg HR']) {
    assert.match(overview, new RegExp(`>${header}<`));
  }
  assert.match(overview, /overflow-x-auto/);
  assert.match(overview, /showRunAveragePace \? 'min-w-\[800px\]'/);
  assert.match(source, /<WorkoutOverviewList\s+showRunAveragePace\s+showAverageHeartRate/);
  assert.match(overview, /formatWorkoutOverviewHeartRate\(row\)/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync('src/app/screens/PlanningAthleteView.tsx', 'utf8');

test('Athlete Workouts Overview wires an accessible chevron into the shared expandable list', () => {
  assert.match(source, /<WorkoutOverviewList/);
  assert.match(source, /isRowExpanded=\{\(row\) => expandedWorkoutIds\.has\(row\.id\)\}/);
  assert.match(source, /aria-label=\{expanded \? 'Collapse workout details' : 'Expand workout details'\}/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /toggleWorkoutDetails\(row\.id\)/);
  assert.match(source, /ChevronUp/);
  assert.match(source, /ChevronDown/);
});

test('scheduled and completed coach rows retain assignments for inline steps and notes', () => {
  assert.match(source, /status: 'completed',[\s\S]*?plannedDetails: assignment/);
  assert.match(source, /status: getOverviewStatus\(assignment\),[\s\S]*?plannedDetails: assignment/);
  assert.match(source, /return 'scheduled'/);
  assert.match(source, /return 'completed'/);
  assert.match(source, /<AssignedWorkoutInlineDetails workout=\{row\.plannedDetails\}/);
  assert.match(source, /Could not load workout details\. Please try again\./);
});

test('Garmin-only coach rows keep their status label and explanatory expansion', () => {
  assert.match(source, /statusLabel: row\.origin === 'garmin' \? getRunOriginLabel\(row\.origin\) : undefined/);
  assert.match(source, /showOrigin: false/);
  assert.match(source, /No planned workout details\. This run was imported from Garmin\./);
  assert.doesNotMatch(source, /statusLabel:.*Planned/);
});

test('Weekly Running Target editor and existing overview summary remain alongside expansion', () => {
  assert.match(source, /Weekly Running Target/);
  assert.match(source, /updateAthleteWeeklyRunningTarget/);
  assert.match(source, /completedSummary\.totalDistanceLabel/);
  assert.match(source, /completedSummary\.totalTimeLabel/);
  assert.match(source, /completedSummary\.runs/);
});

test('coach Athlete Workouts Overview opts into authoritative actual Run pace', () => {
  assert.match(source, /actualRunDistanceKm: workout\.actualRunDistanceKm \?\? null/);
  assert.match(source, /actualRunDurationSeconds: workout\.actualRunDurationSeconds \?\? null/);
  assert.match(source, /<WorkoutOverviewList\s+showRunAveragePace/);
  assert.doesNotMatch(source, /actualRun(?:DistanceKm|DurationSeconds): workout\.avgPace/);
});

test('athlete overview defaults source to Coach Workouts and exposes all options', () => {
  assert.match(source, /useState<WorkoutSourceFilter>\('coach'\)/);
  assert.match(source, /<option value="coach">Coach Workouts<\/option>/);
  assert.match(source, /<option value="all">All<\/option>/);
  assert.match(source, /<option value="garmin">Garmin Runs<\/option>/);
});

test('source and workout-name filters compose without changing Run pace rendering', () => {
  assert.match(source, /matchesWorkoutFilters\(row\.title, row\.origin, workoutSource, normalizedSearchQuery\)/);
  assert.match(source, /showRunAveragePace/);
  assert.match(source, /actualRunDistanceKm: workout\.actualRunDistanceKm/);
  assert.match(source, /actualRunDurationSeconds: workout\.actualRunDurationSeconds/);
});

test('source controls remain bounded and stack before the small-screen breakpoint', () => {
  assert.match(source, /grid min-w-0 gap-3/);
  assert.match(source, /sm:grid-cols-\[minmax\(0,12rem\)_minmax\(0,1fr\)\]/);
  assert.match(source, /id="athlete-workout-source"/);
  assert.match(source, /id="athlete-workout-search"/);
});

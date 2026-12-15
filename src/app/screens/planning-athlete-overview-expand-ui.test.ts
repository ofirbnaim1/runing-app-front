import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');
const source = readFileSync('src/app/screens/PlanningAthleteView.tsx', 'utf8');

test('Athlete Workouts Overview wires an accessible chevron into the shared expandable list', () => {
  assert.match(source, /<AthleteHistoryWeeks/);
  assert.match(source, /isRowExpanded=\{\(row\) => expandedWorkoutIds\.has\(row\.id\)\}/);
  assert.match(source, /aria-label=\{expanded \? t\('Collapse workout details'\) : t\('Expand workout details'\)\}/);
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

test('expanded coach row shows the workout page structure (strip + step timeline), not boxed step cards', () => {
  const presentation = read('src/app/components/planning/AssignedWorkoutPresentation.tsx');
  const inline = presentation.slice(presentation.indexOf('export function AssignedWorkoutInlineDetails'), presentation.indexOf('export function AssignedWorkoutPlanView'));
  assert.match(inline, /<StructureStrip steps=\{steps\}/);
  assert.match(inline, /<ScheduledStepList steps=\{steps\}/);
  assert.doesNotMatch(inline, /AthleteWorkoutStepCard/);
});

test('Garmin-only coach rows keep their status label and explanatory expansion', () => {
  // An unplanned run is tagged by the by-week history rows.
  assert.match(read('src/app/components/coach/athlete-view/AthleteHistoryWeeks.tsx'), /origin === 'garmin'\) return \{ label: row\.historyImportId \? t\('Imported'\) : t\('Unplanned'\)/);
  assert.match(source, /No planned workout details\. This run was imported from Garmin\./);
  assert.doesNotMatch(source, /statusLabel:.*Planned/);
});

test('Weekly Running Target editor and existing overview summary remain alongside expansion', () => {
  assert.match(source, /updateAthleteWeeklyRunningTarget/);
  // The three all-time total tiles are gone: the weeks carry their own numbers.
  assert.doesNotMatch(source, /completedSummary/);
});

test('coach Athlete Workouts Overview opts into authoritative actual Run pace', () => {
  assert.match(source, /actualRunAvgPaceSecondsPerKm: workout\.actualRunAvgPaceSecondsPerKm \?\? null/);
  assert.match(source, /<AthleteHistoryWeeks/);
  assert.doesNotMatch(source, /actualRunAvgPaceSecondsPerKm: workout\.avgPace/);
});

test('athlete overview defaults source to every run and exposes all options', () => {
  assert.match(source, /useState<WorkoutSourceFilter>\('all'\)/);
  assert.match(source, /<HistoryFilterChips value=\{workoutSource\}/);
});

test('source and workout-name filters compose without changing Run pace rendering', () => {
  assert.match(source, /matchesWorkoutFilters\(row\.title, row\.origin, workoutSource, normalizedSearchQuery\)/);
  assert.match(source, /actualRunAvgPaceSecondsPerKm: workout\.actualRunAvgPaceSecondsPerKm/);
});

test('source controls remain bounded and stack before the small-screen breakpoint', () => {
  assert.match(source, /relative min-w-0 lg:max-w-sm/);
  assert.match(source, /id="athlete-workout-search"/);
});

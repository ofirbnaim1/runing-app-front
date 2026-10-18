import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Workouts is one list of standard rows: no inline expansion, no Upcoming area, no Select button', () => {
  const source = read('src/app/screens/Workouts.tsx');
  assert.match(source, /<WorkoutRow/);
  assert.doesNotMatch(source, /toggleWorkoutDetails|expandedWorkoutIds|AssignedWorkoutInlineDetails|Upcoming · next 7 days|Select runs to compare/);
  assert.doesNotMatch(source, /getAthletePlannedWorkoutDetail/);
});

test('Compare starts from a long press (mobile) or a hover checkbox (desktop) and stays in the URL', () => {
  const source = read('src/app/screens/Workouts.tsx');
  const table = read('src/app/components/workouts/WorkoutsTable.tsx');
  assert.match(source, /function useLongPress/);
  assert.match(source, /LONG_PRESS_MS/);
  assert.match(source, /Long press a run to select runs for comparison\./);
  assert.match(source, /toggleCompare\(workout\.activityId!\)/);
  assert.match(source, /t\('Compare \(\{count\}\)', \{ count: selectedWorkoutIds\.length \}\)/);
  assert.match(source, /navigate\(buildCompareHref\(selectedWorkoutIds\), \{ state: \{ selectedWorkoutIds \} \}\)/);
  assert.match(table, /group-hover:opacity-100/);
  assert.match(table, /type="checkbox"/);
});

test('the desktop table has sortable column headers with aria-sort', () => {
  const table = read('src/app/components/workouts/WorkoutsTable.tsx');
  for (const header of ["'Date'", "'Workout'", "'Distance'", "'Duration'", "'Heart rate'", "'Status'"]) {
    assert.ok(table.includes(`label: ${header}`), header);
  }
  assert.match(table, /label: AVG_PACE_LABEL/);
  assert.match(table, /aria-sort=/);
  assert.match(table, /onSort\(column\.key\)/);
});

test('rows show the Avg pace and open the run with Back to the same list', () => {
  const source = read('src/app/screens/Workouts.tsx');
  const cardType = read('src/app/screens/workoutCardTypes.ts');
  assert.match(source, /actualRunAvgPaceSecondsPerKm: completed\.actualRunAvgPaceSecondsPerKm \?\? null/);
  assert.match(cardType, /actualRunAvgPaceSecondsPerKm: number \| null/);
  assert.match(source, /navigate\(`\/workout\/\$\{workout\.activityId\}`/);
});

test('filters, search and Select mode live in the URL and Back links carry them', () => {
  const source = read('src/app/screens/Workouts.tsx');
  assert.match(source, /const urlState = readWorkoutsUrlState\(searchParams\)/);
  assert.match(source, /setSearchParams\(\(current\) => writeWorkoutsUrlState\(current, patch\), \{ replace: true/);
  assert.equal(source.split("withCurrentSearch({ to: '/workouts', label: t('Workouts') }, location.search)").length - 1, 2);
});

test('one Filter button opens the sheet; active filters are removable chips; one summary line', () => {
  const source = read('src/app/screens/Workouts.tsx');
  const sheet = read('src/app/components/workouts/WorkoutsFilterSheet.tsx');
  assert.match(source, /<WorkoutsFilterSheet/);
  assert.match(source, /data-testid="active-filters"/);
  assert.match(source, /t\('Remove filter \{label\}'/);
  assert.match(source, /data-testid="workouts-summary"/);
  assert.match(source, /formatWeekRange\(week\.weekStart, todayKey\)/);
  assert.match(source, /getEarlierFeedWindow\(loadedFrom\)/);
  assert.match(source, /toFeedRequestRange\(window\)/);
  assert.match(sheet, /t\('Date range'\)/);
  assert.match(sheet, /t\('Workout type'\)/);
  assert.match(sheet, /t\('Status'\)/);
  assert.match(sheet, /<BottomSheet/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

// 2026-11-03: the athlete view's board and performance tabs use one week navigator — same look,
// own row on phones, beside the title from `sm`, and "This week" keeps its slot so nothing shifts.
test('athlete view tabs share the fill week navigator', () => {
  const nav = read('src/app/components/coach/WeekNavigator.tsx');
  assert.match(nav, /fill \? 'w-full flex-nowrap gap-2 sm:w-auto'/);
  assert.match(nav, /fill \? 'flex-1 whitespace-nowrap sm:w-\[8\.5rem\] sm:flex-none'/);
  assert.match(nav, /g-btn g-btn-sm h-11 \$\{isCurrent \? 'invisible' : ''\}/);
  assert.match(read('src/app/components/coach/athlete-view/AthletePerformancePanel.tsx'), /<WeekNavigator [^>]*label=\{t\('Week'\)\} fill \/>/);
  assert.match(read('src/app/screens/PlanningAthleteView.tsx'), /onChange=\{setSummaryWeekStart\}\s*fill\s*\/>/);
});

// 2026-11-07: the coach plans ahead on the athlete board, so its arrow has no end. Surfaces that only show what was
// run keep the stop at the current week.
test('only the athlete board goes past the current week', () => {
  assert.match(read('src/app/components/coach/WeekNavigator.tsx'), /disabled=\{!allowFuture && !canGoToNextWeek\(weekStart, currentWeekStart\)\}/);
  assert.match(read('src/app/screens/PlanningAthleteView.tsx'), /<WeekNavigator[^>]*\ballowFuture\b[^>]*onChange=\{setSummaryWeekStart\}/);
  assert.doesNotMatch(read('src/app/components/coach/athlete-view/AthletePerformancePanel.tsx'), /allowFuture/);
  assert.doesNotMatch(read('src/app/screens/PlanningAthletes.tsx'), /allowFuture/);
});

test('a board week past the half year still loads its races and away days', () => {
  assert.match(read('src/app/screens/PlanningAthleteView.tsx'), /return shownWeekEnd > halfYear \? shownWeekEnd : halfYear;/);
});

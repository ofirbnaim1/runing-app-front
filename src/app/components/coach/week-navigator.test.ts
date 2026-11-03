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

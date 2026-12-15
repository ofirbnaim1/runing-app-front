import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

// Owner, 2026-11-08: a long workout name never breaks onto a second line and is never cut with "…" on a workout
// card. The font shrinks instead (FitOneLine).
// Owner, 2026-11-11: but it must stay readable (Library rows shrank to 2px). Every workout-name surface shrinks
// down to a floor (11px on cards and rows, 10px in the narrow board cells) and only below it wraps, at the joints.
const places: Array<[string, RegExp]> = [
  ['src/app/components/home/TodayCard.tsx', /<h3 className="g-today-title min-w-0" data-testid="today-plan-title"><FitOneLine minPx=\{11\} dir="auto">\{breakAtJoints\(title\)\}<\/FitOneLine><\/h3>/],
  ['src/app/components/home/TodayCard.tsx', /<h3 className="g-h3 m-0 min-w-0"><FitOneLine minPx=\{11\} dir="auto">\{breakAtJoints\(title\)\}<\/FitOneLine><\/h3>/],
  ['src/app/components/home/TodayCard.tsx', /<FitOneLine className="text-sm" minPx=\{11\} dir="auto">\{breakAtJoints\(title\)\}<\/FitOneLine>/],
  ['src/app/components/home/TodayCard.tsx', /<FitOneLine minPx=\{11\} dir="auto">\{breakAtJoints\(resultTitle \|\| t\('Unplanned'\)\)\}<\/FitOneLine>/],
  ['src/app/components/training-calendar/WorkoutsAgenda.tsx', /<b><FitOneLine minPx=\{11\} dir="auto">\{breakAtJoints\(getEntryTitle\(entry\)\)\}<\/FitOneLine><\/b>/],
  ['src/app/components/coach-board/MobileWeekBoard.tsx', /<FitOneLine dir="ltr" minPx=\{10\}[^>]*data-testid="mboard-code">/],
  ['src/app/components/coach-board/CoachBoard.tsx', /<FitOneLine dir="ltr" minPx=\{10\}[^>]*data-testid="board-chip-code">/],
  ['src/app/components/coach-board/CoachBoard.tsx', /<FitOneLine dir="auto" minPx=\{10\}[^>]*title=\{chip\.name\}>\{breakAtJoints\(chip\.name\)\}<\/FitOneLine>/],
  ['src/app/components/coach-board/BoardChipParts.tsx', /<FitOneLine dir="auto" minPx=\{10\}>\{breakAtJoints\(item\.name\)\}<\/FitOneLine>/],
  ['src/app/components/coach-board/BoardWorkoutCard.tsx', /title=\{<FitOneLine minPx=\{11\} dir="ltr">\{breakAtJoints\(code\)\}<\/FitOneLine>\}/],
  ['src/app/components/coach/athlete-view/AthleteWeekDays.tsx', /<FitOneLine minPx=\{11\}[^>]*>\{breakAtJoints\(row\.name\)\}<\/FitOneLine>/],
  ['src/app/components/coach/athlete-view/AthleteHistoryWeeks.tsx', /<FitOneLine minPx=\{11\}[^>]*>\{breakAtJoints\(row\.title\)\}<\/FitOneLine>/],
  ['src/app/components/workouts/WorkoutOverviewList.tsx', /<FitOneLine minPx=\{11\} dir="auto">\{breakAtJoints\(row\.title\)\}<\/FitOneLine>/],
  ['src/app/components/planning/LibraryRailBrowser.tsx', /<FitOneLine className="g-rl-row-code" minPx=\{11\} dir="ltr">\{breakAtJoints\(row\.kind === 'saved'/],
  ['src/app/components/planning/LibraryRailBrowser.tsx', /<FitOneLine className="g-rl-row-code" minPx=\{11\} dir="ltr">\{breakAtJoints\(template\.code \|\| template\.name\)\}/],
  // 2026-11-18: the run page name in the coach top bar shrank to ~6px (the bars had no floor). Bars and page title too.
  ['src/app/components/shell/CoachTopBar.tsx', /<FitOneLine className="g-topbar-title" minPx=\{12\} dir="auto"[^>]*>\{breakAtJoints\(title \|\| fallbackTitle\)\}<\/FitOneLine>/],
  ['src/app/components/glass/PageHeader.tsx', /<FitOneLine className="g-h3" minPx=\{11\} dir="auto">\{breakAtJoints\(text\)\}<\/FitOneLine>/],
  ['src/app/components/glass/PageHeader.tsx', /<FitOneLine minPx=\{14\} dir="auto">\{typeof title === 'string' \? breakAtJoints\(title\) : title\}<\/FitOneLine>/],
];

test('a workout name shrinks to one line down to a readable floor, never "…"', () => {
  for (const [place, pattern] of places) assert.match(read(place), pattern, place);
  assert.match(read('src/app/components/brand/FitOneLine.tsx'), /if \(scaled >= minPx\)/);
  // The phone board cell used to clamp the code to two lines.
  assert.doesNotMatch(read('src/app/components/coach-board/MobileWeekBoard.tsx'), /line-clamp-2[^"]*" data-testid="mboard-code"/);
});

// Owner 2026-12-11: the home card broke "1.5K" from "@3:35" at the end of a line; a step keeps its pace.
test('a code wraps only before its joints, never inside "T-10s" or between a step and its @pace', async () => {
  const source = read('src/app/components/brand/FitOneLine.tsx');
  assert.doesNotMatch(source, /\.replace\(\/\(\[[^\]]*@[^\]]*\]\)\/g/);
  assert.ok(source.includes(String.raw`code.replace(/-/g, '‑').replace(/([+›·/→])/g,'​$1')`));
});

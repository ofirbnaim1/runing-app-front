import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

// Owner, 2026-11-08: a long workout name never breaks onto a second line and is never cut with "…" on a workout
// card. The font shrinks instead (FitOneLine).
const places: Array<[string, RegExp]> = [
  ['src/app/components/home/TodayCard.tsx', /<h3 className="g-today-title"><FitOneLine dir="auto">\{title\}<\/FitOneLine><\/h3>/],
  ['src/app/components/home/TodayCard.tsx', /<h3 className="g-h3 m-0 min-w-0"><FitOneLine dir="auto">\{title\}<\/FitOneLine><\/h3>/],
  ['src/app/components/home/TodayCard.tsx', /<FitOneLine className="text-sm" dir="auto">\{title\}<\/FitOneLine>/],
  ['src/app/components/home/TodayCard.tsx', /<FitOneLine dir="auto">\{resultTitle \|\| t\('Unplanned'\)\}<\/FitOneLine>/],
  ['src/app/components/training-calendar/WorkoutsAgenda.tsx', /<b><FitOneLine dir="auto">\{getEntryTitle\(entry\)\}<\/FitOneLine><\/b>/],
  ['src/app/components/coach-board/MobileWeekBoard.tsx', /<FitOneLine dir="ltr"[^>]*data-testid="mboard-code">/],
  ['src/app/components/coach-board/CoachBoard.tsx', /<FitOneLine dir="ltr"[^>]*data-testid="board-chip-code">/],
  ['src/app/components/coach-board/CoachBoard.tsx', /<FitOneLine dir="auto"[^>]*title=\{chip\.name\}>\{breakAtJoints\(chip\.name\)\}<\/FitOneLine>/],
  ['src/app/components/coach-board/BoardChipParts.tsx', /<FitOneLine dir="auto"[^>]*>\{breakAtJoints\(item\.name\)\}<\/FitOneLine>/],
  ['src/app/components/coach-board/BoardWorkoutCard.tsx', /title=\{<FitOneLine dir="ltr">\{code\}<\/FitOneLine>\}/],
  ['src/app/components/coach/athlete-view/AthleteWeekDays.tsx', /<FitOneLine[^>]*>\{row\.name\}<\/FitOneLine>/],
  ['src/app/components/coach/athlete-view/AthleteHistoryWeeks.tsx', /<FitOneLine[^>]*>\{row\.title\}<\/FitOneLine>/],
  ['src/app/components/workouts/WorkoutOverviewList.tsx', /<FitOneLine dir="auto">\{row\.title\}<\/FitOneLine>/],
  ['src/app/components/planning/LibraryRailBrowser.tsx', /<FitOneLine className="g-rl-row-code" dir="ltr">\{row\.kind === 'saved'/],
  ['src/app/components/planning/LibraryRailBrowser.tsx', /<FitOneLine className="g-rl-row-code" dir="ltr">\{template\.code \|\| template\.name\}/],
];

test('a workout name stays on one line and shrinks instead of wrapping or "…"', () => {
  for (const [place, pattern] of places) assert.match(read(place), pattern, place);
  // Narrow board cells: shrink to a 10px floor, only then a second line.
  assert.match(read('src/app/components/coach-board/MobileWeekBoard.tsx'), /<FitOneLine dir="ltr" minPx=\{10\}[^>]*data-testid="mboard-code">/);
  assert.match(read('src/app/components/coach-board/CoachBoard.tsx'), /<FitOneLine dir="ltr" minPx=\{10\}[^>]*data-testid="board-chip-code">/);
  assert.match(read('src/app/components/coach-board/CoachBoard.tsx'), /<FitOneLine dir="auto" minPx=\{10\}[^>]*title=\{chip\.name\}>/);
  assert.match(read('src/app/components/coach-board/BoardChipParts.tsx'), /<FitOneLine dir="auto" minPx=\{10\}>\{breakAtJoints\(item\.name\)\}/);
  assert.match(read('src/app/components/brand/FitOneLine.tsx'), /if \(scaled >= minPx\)/);
  // The phone board cell used to clamp the code to two lines.
  assert.doesNotMatch(read('src/app/components/coach-board/MobileWeekBoard.tsx'), /line-clamp-2[^"]*" data-testid="mboard-code"/);
});

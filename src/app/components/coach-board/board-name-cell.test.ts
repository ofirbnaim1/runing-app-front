import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { boardWeekKmFill } from './mobile-board.ts';
import { stickyHeadShift } from './useStickyBoardHead.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const week = { targetKm: 80, targetIsProposal: false, plannedQualityKm: 30, plannedAutofillKm: 20, unplannedKm: 0 };

// 2026-12-18, the coach on the board's athlete cell: "it doesn't look good" -> option A of the sketch. The km of
// the week gets a bar of the same "done/target" the line shows.
test('the km bar is the share of the same done/target the line shows', () => {
  assert.equal(boardWeekKmFill(40, week), 0.5);
  assert.equal(boardWeekKmFill(0, week), 0);
  // Past the target the bar is full (the line turns amber), never wider.
  assert.equal(boardWeekKmFill(95, week), 1);
  // A target the system only proposed shows no target on the line, so no bar either.
  assert.equal(boardWeekKmFill(40, { ...week, targetIsProposal: true }), null);
  // No target: the bar measures against the scheduled km, as the line does (30+20 = 50).
  assert.equal(boardWeekKmFill(25, { ...week, targetKm: null }), 0.5);
  assert.equal(boardWeekKmFill(10, null), null);
});

// 2026-12-18, the coach: "in the sticky row I want the day/date row too". The table sits in a sideways scroller,
// so the row is moved by script under the computer's top bar.
test('the day row rides under the top bar, never above its place or past the table', () => {
  // The table still below the bar: the row stays where it is.
  assert.equal(stickyHeadShift(200, 1000, 48, 64), 0);
  // Scrolled 300px past the bar: the row moves down 300 + 64 - 0 to sit under the bar.
  assert.equal(stickyHeadShift(-300, 1000, 48, 64), 364);
  // Near the table's end it stops on the last row, not below the table.
  assert.equal(stickyHeadShift(-2000, 1000, 48, 64), 952);
});

test('the board wires the sticky day row and the one-line tags on both screens', () => {
  const desk = read('./CoachBoard.tsx');
  assert.match(desk, /useStickyBoardHead\(headRef, isDesktop/);
  assert.match(desk, /<thead ref=\{headRef\}/);
  // Every state tag on the name line, the deload tag no longer on a line of its own.
  assert.match(desk, /data-testid="athlete-name-line">[\s\S]*?<AthleteWeekFlags[\s\S]*?<AthleteDeloadTag[\s\S]*?<\/span>\s*<AthleteBoardGoal/);
  const phone = read('./MobileWeekBoard.tsx');
  assert.match(phone, /data-testid="mboard-tags">[\s\S]*?<AthleteWeekFlags[\s\S]*?<AthleteDeloadTag/);
  assert.match(phone, /<WeekKmBar fill=\{kmFill\}/);
  // The hover rows of the km stay (scheduled / suggested / quality), now beside the bar.
  const parts = read('./WeekAutofillParts.tsx');
  assert.match(parts, /<HoverCard\.Root[\s\S]*?athlete-week-scheduled[\s\S]*?<\/HoverCard\.Root>[\s\S]*?<WeekKmBar/);
});

// 2026-12-19, the coach: "why is this not aligned right?" The name cell is a <th>, which the browser centres, so
// the goal box's two lines sat in the middle. The cell starts its text at the start side (the right in Hebrew).
test('the name cell of the computer board starts its text at the start side, not centred like a th', () => {
  const desk = read('./CoachBoard.tsx');
  assert.match(desk, /<th scope="row" className=\{cn\('[^']*\btext-start\b[^']*'[^>]*>\s*\{\/\* Option A/);
});

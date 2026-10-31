import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { countScheduledAthletes, filterRowsByName, pickSelectedDate } from './day-first.ts';

const row = (athleteId: string, name: string, chipsByDate: Record<string, number>) => ({
  athleteId,
  name,
  cells: ['2026-10-18', '2026-10-19'].map((date) => ({
    athleteId,
    date,
    chips: Array.from({ length: chipsByDate[date] ?? 0 }, () => ({}) as never),
  })),
});

test('counts the athletes that have a workout on the chosen day', () => {
  const rows = [row('1', 'מאיה', { '2026-10-18': 1 }), row('2', 'נועה', {}), row('3', 'יואב', { '2026-10-18': 2 })];
  assert.deepEqual(countScheduledAthletes(rows, '2026-10-18'), { scheduled: 2, total: 3 });
  assert.deepEqual(countScheduledAthletes(rows, '2026-10-19'), { scheduled: 0, total: 3 });
});

test('the phone opens on today in the current week, else on the first day', () => {
  assert.equal(pickSelectedDate('2026-10-18', '2026-10-20'), '2026-10-20');
  assert.equal(pickSelectedDate('2026-10-25', '2026-10-20'), '2026-10-25');
  assert.equal(pickSelectedDate('2026-10-18', '2026-10-20', '2026-10-22'), '2026-10-22');
  assert.equal(pickSelectedDate('2026-10-25', '2026-10-20', '2026-10-22'), '2026-10-25');
});

test('search keeps the athletes whose name contains the text', () => {
  const rows = [{ name: 'מאיה ברק' }, { name: 'נועה כהן' }, { name: 'Dana Levi' }];
  assert.deepEqual(filterRowsByName(rows, ' ברק ').map((item) => item.name), ['מאיה ברק']);
  assert.deepEqual(filterRowsByName(rows, 'dana').map((item) => item.name), ['Dana Levi']);
  assert.equal(filterRowsByName(rows, '').length, 3);
});

test('the phone board is day-first: week strip, "+" opens the Library for that athlete and day, a pick places at once', () => {
  const view = readFileSync(new URL('./DayFirstView.tsx', import.meta.url), 'utf8');
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  assert.match(view, /role="radiogroup"/);
  assert.match(view, /data-testid="day-row-add"/);
  assert.match(view, /sticky bottom-/);
  assert.match(board, /onAdd=\{\(athleteId, date\) => navigate\(buildAssignWorkoutPath\(athleteId, date, weekStart\)\)\}/);
  // A pick places the workout through placeTemplate (toast with Undo); no confirm step.
  assert.match(board, /void placeTemplate\(\{ templateId: template\.templateId, name: template\.name, athleteId: target\.athleteId, date: target\.date \}\)/);
});

test('the desktop toolbar is one row and the old filter card is only on the list', () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  const screen = readFileSync(new URL('../../screens/PlanningAssignments.tsx', import.meta.url), 'utf8');
  assert.match(board, /data-testid="board-search"/);
  assert.match(board, /data-testid="board-group-select"/);
  assert.match(screen, /\{activeView === 'list' \? \(\s*<GlassCard as="section"[^>]*aria-label=\{t\('Filters'\)\}/);
  assert.doesNotMatch(screen, /renderBoardCard|openBoardCardMove/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('week proposal: coach route, Home card from Thursday, nothing changes the mobile board', () => {
  const routes = read('../routes.tsx');
  assert.match(routes, /path: "\/planning\/proposal",\s*element: <CoachRoute><WeekProposal \/><\/CoachRoute>/);
  const dashboard = read('./PlanningDashboard.tsx');
  assert.match(dashboard, /lead=\{<><WeekProposalCard \/><RaceGoalSuggestions embedded \/><\/>\}/);
  const card = read('../components/coach-board/WeekProposalCard.tsx');
  assert.match(card, /proposalWeekStart\(todayIsoDate\(\)\)/);
  assert.match(card, /<Link to=\{WEEK_PROPOSAL_PATH\}/);
  const board = read('../components/coach-board/MobileWeekBoard.tsx');
  assert.doesNotMatch(board, /WeekProposal/);
});

test('week proposal screen: approve, reject and restore go through the board autofill hook', () => {
  const screen = read('./WeekProposal.tsx');
  assert.match(screen, /api\.autofill\.approve\(\[row\.athleteId\]\)/);
  assert.match(screen, /api\.autofill\.approve\(readyIds\)/);
  assert.match(screen, /api\.autofill\.rejectWeeks\(\[row\.athleteId\]\)/);
  assert.match(screen, /api\.autofill\.restoreRejections\(row\.athleteId\)/);
  // Easy runs carry no pace target; the athlete preview hides the proposal wording.
  const rows = read('../components/coach-board/ProposalWeekView.tsx');
  assert.match(rows, /run\.kind === 'easy' \? <span className="g-caption g-muted">\{t\('No pace target'\)\}/);
  assert.match(screen, /function PreviewSheet/);
  // The screen and the season week editor draw a week with the same rows, strip and numbers.
  const season = read('../components/coach/season/SeasonWeekPreview.tsx');
  for (const part of ['<ProposalDayRows', '<ProposalStrip', '<ProposalStats']) {
    assert.ok(screen.includes(part), part);
    assert.ok(season.includes(part), part);
  }
});

test('athletes tab: the roster shows the week proposal row', () => {
  const athletes = read('./PlanningAthletes.tsx');
  assert.match(athletes, /\{tab === 'roster' \? \([\s\S]*<WeekProposalRow \/>/);
});

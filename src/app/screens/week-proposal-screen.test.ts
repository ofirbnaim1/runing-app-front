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
  // "שבוע מוצע" opens the board on the proposed week with its suggestions open (2026-11-29).
  assert.match(card, /<Link to=\{boardProposalPath\(weekStart\)\}/);
  assert.doesNotMatch(card, /to=\{WEEK_PROPOSAL_PATH\}/);
  assert.match(card, /panel=suggestions/);
  assert.match(read('./PlanningAssignments.tsx'), /openSuggestions=\{searchParams\.get\('panel'\) === 'suggestions'\}/);
  const board = read('../components/coach-board/MobileWeekBoard.tsx');
  assert.doesNotMatch(board, /WeekProposal/);
});

test('week proposal screen: approve, reject and restore go through the board autofill hook', () => {
  const screen = read('./WeekProposal.tsx');
  // Approving reads the week again first (a week already scheduled from another window is never scheduled twice),
  // then goes through the board autofill hook.
  assert.match(screen, /api\.approve\(\[row\.athleteId\]\)/);
  assert.match(screen, /api\.approve\(readyIds\)/);
  assert.doesNotMatch(screen, /api\.autofill\.approve\(/);
  // Approving does not send to the watch: the button and the status say "approved", never "sent", and the drafts
  // of the week are sent from this screen, for athletes with a watch only.
  assert.doesNotMatch(screen, /Approve and send|Approved · sent/);
  assert.match(screen, /api\.garminAthleteIds\.has\(item\.athleteId\)/);
  assert.match(screen, /<GarminBulkSend /);
  assert.doesNotMatch(read('../components/coach-board/week-proposal-view.ts'), /Approved · sent/);
  const hook = read('../components/coach-board/useWeekProposals.ts');
  assert.match(hook, /fresh = await loadAssignments\(\)/);
  assert.match(hook, /return await autofill\.approve\(athleteIds\)/);
  assert.match(screen, /api\.autofill\.rejectWeeks\(\[row\.athleteId\]\)/);
  assert.match(screen, /api\.autofill\.restoreRejections\(row\.athleteId\)/);
  // Easy runs carry no pace target; the athlete preview hides the proposal wording.
  const rows = read('../components/coach-board/ProposalWeekView.tsx');
  assert.match(rows, /run\.kind === 'easy' \? <span className="g-caption g-muted">\{t\('No pace target'\)\}/);
  // "כך הספורטאי יראה" is one sheet, on this screen and on every board suggestion card.
  assert.match(screen, /<ProposalPreviewSheet /);
  assert.match(read('../components/coach-board/SuggestionsPanel.tsx'), /<ProposalPreviewSheet /);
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

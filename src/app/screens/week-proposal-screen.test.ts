import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('week proposal: coach route, Home card from Thursday, nothing changes the mobile board', () => {
  const dashboard = read('./PlanningDashboard.tsx');
  assert.match(dashboard, /lead=\{<><WeekProposalCard \/><ProposalNotesReportLead \/><ProposalBuildRunLead \/><RaceGoalSuggestions embedded \/><\/>\}/);
  const card = read('../components/coach-board/WeekProposalCard.tsx');
  assert.match(card, /proposalWeekStart\(todayIsoDate\(\)\)/);
  // "שבוע מוצע" opens the board on the proposed week with its suggestions open (2026-11-29).
  assert.match(card, /<Link to=\{boardProposalPath\(weekStart\)\}/);
  assert.match(read('../components/coach-board/week-proposal-view.ts'), /panel=suggestions/);
  assert.match(read('./PlanningAssignments.tsx'), /openSuggestions=\{searchParams\.get\('panel'\) === 'suggestions'\}/);
  const board = read('../components/coach-board/MobileWeekBoard.tsx');
  assert.doesNotMatch(board, /WeekProposal/);
});

test('week proposal screen: removed, the old route redirects to the board suggestions', () => {
  assert.equal(existsSync(new URL('./WeekProposal.tsx', import.meta.url)), false);
  const redirect = read('../navigation/ProposalRedirect.tsx');
  assert.match(redirect, /<Navigate to=\{boardProposalPath\(week, athlete\)\} replace \/>/);
  assert.match(read('../routes.tsx'), /path: "\/planning\/proposal",\s*element: <CoachRoute><ProposalRedirect \/><\/CoachRoute>/);
  // Approving goes through the board autofill hook, and "how the athlete will see the week" is one sheet on every suggestion card.
  const hook = read('../components/coach-board/useWeekProposals.ts');
  assert.match(hook, /fresh = await loadAssignments\(\)/);
  assert.match(hook, /return await autofill\.approve\(athleteIds\)/);
  assert.match(read('../components/coach-board/SuggestionsPanel.tsx'), /<ProposalPreviewSheet /);
  assert.doesNotMatch(read('../components/coach-board/week-proposal-view.ts'), /Approved · sent/);
  // The season week editor draws a week with the shared rows, strip and numbers.
  const season = read('../components/coach/season/SeasonWeekPreview.tsx');
  for (const part of ['<ProposalDayRows', '<ProposalStrip', '<ProposalStats']) assert.ok(season.includes(part), part);
});

test('athletes tab: the roster shows the week proposal row', () => {
  const athletes = read('./PlanningAthletes.tsx');
  assert.match(athletes, /\{tab === 'roster' \? \([\s\S]*<WeekProposalRow \/>/);
});

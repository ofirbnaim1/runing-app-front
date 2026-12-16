import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('Progress shows the athlete their own fitness and freshness (90 days) with an "i" that explains it', () => {
  const screen = read('src/app/screens/Progress.tsx');
  assert.match(screen, /\{isAthlete \? <FormCard \/> : null\}/);
  const card = read('src/app/components/progress/FormCard.tsx');
  assert.match(card, /const FITNESS_DAYS = 90;/);
  assert.match(card, /fetchMyFitness\(FITNESS_DAYS\)/);
  assert.match(card, /aria-expanded=\{infoOpen\}/);
  assert.match(card, /aria-controls=\{infoId\}/);
  assert.match(card, /hidden=\{!open\}/);
  assert.match(card, /isEndpointUnavailable\(error\)/);
  assert.match(card, /toApiError\(error\)\.message/);
});

test('the coach side has no training load / fitness card (owner 2026-12-16: "תמחק את העומס וכושר")', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  const panel = read('src/app/components/coach/athlete-view/AthletePerformancePanel.tsx');
  assert.doesNotMatch(view, /getCoachAthleteFitness|fitness=\{fitness\}/);
  assert.doesNotMatch(panel, /FitnessCard|TrainingLoadCard|LoadFitnessCard|athlete-load-fitness|Training load and fitness/);
  assert.doesNotMatch(read('src/app/api/coach.ts'), /\/fitness`/);
});

test('the coach hub loads the dashboard and the pending proposals, and no longer the planning counts', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /getCoachDashboard\(/);
  assert.match(hub, /fetchCoachMetricProposals\(\{ status: 'pending' \}\)/);
  assert.doesNotMatch(hub, /getPlanningAthletes|getPlanningGroups|getWorkoutTemplates|listCoachAssignments|getCoachPlanningSummary/);
  assert.match(read('src/app/api/runcompare.ts'), /cachedGet<FitnessResponseDto>\('\/api\/athlete\/fitness'/);
});

test('glossary: the hub is "Today" and the athlete view is titled with the athlete', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  // The hub is "Today" in the menu and back links; on the page the morning greeting is its title.
  assert.match(hub, /const hubBack = \(\) => \(\{ to: '\/planning', label: t\('Today'\) \}\);/);
  assert.match(hub, /title=\{formatGreeting\(now, authContext\?\.user\?\.firstName\)\}/);
  assert.doesNotMatch(hub, /Coach Planning Hub/);
  assert.match(view, /name=\{athleteDisplay\(selectedAthlete\)\}/);
  assert.doesNotMatch(view, /Athlete Workouts Overview/);
});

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

test('the coach athlete view shows the same card for the selected athlete', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(view, /getCoachAthleteFitness\(athleteInsightsId, 90\)/);
  assert.match(view, /fitness=\{fitness\}/);
  assert.match(read('src/app/components/coach/athlete-view/AthletePerformancePanel.tsx'), /<FitnessCard load=\{fitness\} audience="athlete"/);
});

test('the card has a legend, axes with units, a one-line explanation and the form as a word', () => {
  const card = read('src/app/components/fitness/FitnessCard.tsx');
  assert.match(card, /\{t\('Fitness'\)\}/);
  assert.match(card, /\{t\('Fatigue'\)\}/);
  assert.match(card, /Form \(bars\)/);
  assert.match(card, /Values in TRIMP points/);
  assert.match(card, /\{t\(FITNESS_EXPLANATION\)\}/);
  assert.match(card, /\{summary\.label\.word\}/);
  assert.match(card, /role="img"/);
  assert.match(card, /aria-live="polite"/);
  assert.match(card, /Add resting HR and max HR to the athlete profile/);
  assert.match(card, /min-h-11/);
});

test('the coach hub loads the dashboard and the pending proposals, and no longer the planning counts', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /getCoachDashboard\(/);
  assert.match(hub, /fetchCoachMetricProposals\(\{ status: 'pending' \}\)/);
  assert.doesNotMatch(hub, /getPlanningAthletes|getPlanningGroups|getWorkoutTemplates|listCoachAssignments|getCoachPlanningSummary/);
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /cachedGet<CoachPlanningSummaryResponse>\('\/api\/coach\/planning-summary'\)/);
  assert.match(coach, /`\/api\/coach\/athletes\/\$\{encodeURIComponent\(athleteId\)\}\/fitness`/);
  assert.match(read('src/app/api/runcompare.ts'), /cachedGet<FitnessResponseDto>\('\/api\/athlete\/fitness'/);
});

test('glossary: the hub is "Today" and the athlete view is titled with the athlete', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  // The hub is "Today" in the menu and back links; on the page the morning greeting is its title.
  assert.match(hub, /const hubBack = \(\) => \(\{ to: '\/planning', label: t\('Today'\) \}\);/);
  assert.match(hub, /title=\{formatGreeting\(now, authContext\?\.user\?\.firstName\)\}/);
  assert.doesNotMatch(hub, /Coach Planning Hub/);
  assert.match(view, /title=\{athleteDisplay\(selectedAthlete\)\}/);
  assert.doesNotMatch(view, /Athlete Workouts Overview/);
});

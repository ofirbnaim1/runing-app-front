import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(path, 'utf8');

test('the Weekly screen ends with the athlete Fitness & form card', () => {
  const weekly = read('src/app/screens/WeeklyComparison.tsx');
  const overview = read('src/app/components/weekly/WeeklyOverview.tsx');
  assert.match(weekly, /footer=\{isAthlete \? <AthleteFitnessSection \/> : null\}/);
  // The footer is the last thing on the screen, after the week-by-week history.
  assert.ok(overview.indexOf('{footer}') > overview.indexOf('id="weekly-history-title"'));
  const section = read('src/app/components/fitness/AthleteFitnessSection.tsx');
  assert.match(section, /fetchMyFitness\(90\)/);
  assert.match(section, /audience="you"/);
});

test('the coach athlete view shows the same card for the selected athlete', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(view, /getCoachAthleteFitness\(athleteInsightsId, 90\)/);
  assert.match(view, /<FitnessCard\s+load=\{fitness\}\s+audience="athlete"/);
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

test('the coach hub loads its counts from one summary request', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /getCoachPlanningSummary\(\)/);
  assert.doesNotMatch(hub, /getPlanningAthletes|getPlanningGroups|getWorkoutTemplates|listCoachAssignments/);
  assert.match(hub, /assignments: summary\.scheduledThisWeek/);
  const coach = read('src/app/api/coach.ts');
  assert.match(coach, /cachedGet<CoachPlanningSummaryResponse>\('\/api\/coach\/planning-summary'\)/);
  assert.match(coach, /`\/api\/coach\/athletes\/\$\{encodeURIComponent\(athleteId\)\}\/fitness`/);
  assert.match(read('src/app/api/runcompare.ts'), /cachedGet<FitnessResponseDto>\('\/api\/athlete\/fitness'/);
});

test('glossary: the hub is "Today" and the athlete view is titled with the athlete', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(hub, /title=\{t\('Today'\)\}/);
  assert.doesNotMatch(hub, /Coach Planning Hub/);
  assert.match(view, /eyebrow=\{isAthleteMode && selectedAthlete \? t\('Athlete'\)/);
  assert.match(view, /\? athleteDisplay\(selectedAthlete\)/);
  assert.doesNotMatch(view, /Athlete Workouts Overview/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Weekly and team "compliance" is two numbers: adherence ("3 of 4 done") and execution
// ("92% on target"). The screens format both through utils/planScores, never one blended percent.

const read = (path: string) => readFileSync(path, 'utf8');

test('athlete Home shows done and on target as two numbers', () => {
  const home = read('src/app/screens/Home.tsx');
  assert.match(home, /buildPlanScores\(\{ doneCount: weekPlan\.done, missedCount: weekPlan\.missed, executionScore: percentToScore\(weekCompliance\.scorePercent\) \}\)/);
  assert.match(home, /This week's plan/);
  assert.doesNotMatch(home, />Plan compliance</);
  assert.match(home, /weekScores\.adherence \?/);
  assert.match(home, /weekScores\.execution \?/);
});

test('athlete Weekly screen shows done of due and on target separately', () => {
  const overview = read('src/app/components/weekly/WeeklyOverview.tsx');
  assert.match(overview, /buildPlanScores\(\{ doneCount: summary\.doneCount, dueCount: summary\.dueCount, executionScore: summary\.avgComplianceScore \}\)/);
  assert.match(overview, /<PlanScoresInline scores=\{weekScores\} \/>/);
  assert.doesNotMatch(overview, /planned workouts done/);
});

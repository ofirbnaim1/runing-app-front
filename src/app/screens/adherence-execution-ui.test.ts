import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Weekly and team "compliance" is two numbers: adherence ("3 of 4 done") and execution
// ("92% on target"). The screens format both through utils/planScores, never one blended percent.

const read = (path: string) => readFileSync(path, 'utf8');

test('athlete Home shows done and on target as two numbers', () => {
  const home = read('src/app/screens/Home.tsx');
  assert.match(home, /buildPlanScores\(\{ doneCount: weekPlan\.done, missedCount: weekPlan\.missed, executionScore: percentToScore\(weekCompliance\.scorePercent\) \}\)/);
  // One This week card carries both numbers ("3 of 5 done · 92% on target").
  const card = read('src/app/components/home/ThisWeekCard.tsx');
  assert.match(home, /scores=\{weekScores\}/);
  assert.doesNotMatch(home, />Plan compliance</);
  assert.match(card, /const \{ adherence, execution \} = scores;/);
  assert.match(card, /\{adherence \?/);
  assert.match(card, /\{execution \?/);
  assert.match(card, /ADHERENCE_LABEL\.toLowerCase\(\)/);
  assert.match(card, /EXECUTION_LABEL\.toLowerCase\(\)/);
});

test('athlete Weekly screen shows done of due and on target separately', () => {
  const overview = read('src/app/components/weekly/WeeklyOverview.tsx');
  assert.match(overview, /buildPlanScores\(\{ doneCount: summary\.doneCount, dueCount: summary\.dueCount, executionScore: summary\.avgComplianceScore \}\)/);
  assert.match(overview, /<PlanScoresInline scores=\{weekScores\} \/>/);
  assert.doesNotMatch(overview, /planned workouts done/);
});

test('coach dashboard splits team compliance into done and on target', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.match(hub, /adherenceRate: data\?\.teamAdherence,\s*executionScore: data\?\.teamCompliance,/);
  assert.match(hub, /<PlanScoresInline scores=\{teamScores\}/);
  assert.doesNotMatch(hub, /Team compliance/);
});

test('roster has separate Done and On target columns and group numbers', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(roster, /\{ key: 'adherence', label: tk\('Done'\) \},\s*\{ key: 'compliance', label: tk\('On target'\) \},/);
  assert.match(roster, /<td><RosterAdherence row=\{row\} \/><\/td>\s*<td><RosterExecution row=\{row\} \/><\/td>/);
  assert.match(roster, /<PlanScoresInline scores=\{groupScores\(selectedRosterGroup\)\} \/>/);
  assert.doesNotMatch(roster, /RosterCompliance|formatCompliance\(selectedRosterGroup/);
});

test('coach athlete view shows the week as done and on target', () => {
  const insights = read('src/app/components/coach/CoachAthleteInsights.tsx');
  assert.match(insights, /adherenceRate: data\?\.adherenceRate,\s*executionScore: data\?\.avgComplianceScore,/);
  assert.doesNotMatch(insights, /toCompliancePercent\(data\?\.avgComplianceScore\)/);
});

test('groups show done and on target for each group and member', () => {
  const groups = read('src/app/screens/PlanningGroups.tsx');
  assert.match(groups, /adherenceRate: group\.adherence,\s*executionScore: group\.compliance,/);
  assert.match(groups, /adherenceRate: athlete\.weekAdherence,\s*executionScore: athlete\.weekCompliance,/);
  assert.doesNotMatch(groups, /% compliance this week|label="Compliance"/);
});

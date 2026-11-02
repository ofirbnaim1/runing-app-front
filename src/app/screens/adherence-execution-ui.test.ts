import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Weekly and team "compliance" is two numbers: adherence ("3 of 4 done") and execution
// ("92% on target"). The screens format both through utils/planScores, never one blended percent.

const read = (path: string) => readFileSync(path, 'utf8');

test('athlete Home shows done and on target as two numbers', () => {
  // Home (sheet A1) shows only the week's km; the two scores moved to the week and Progress screens.
  // The This week card keeps both numbers ("3 of 5 done · 92% on target") for its next home.
  const home = read('src/app/screens/Home.tsx');
  const card = read('src/app/components/home/ThisWeekCard.tsx');
  assert.doesNotMatch(home, /ThisWeekCard|buildPlanScores/);
  assert.match(card, /const \{ adherence, execution \} = scores;/);
  assert.match(card, /\{adherence \?/);
  assert.match(card, /\{execution \?/);
  assert.match(card, /adherence\.unit/);
  assert.match(card, /execution\.unit/);
});

test('athlete Progress shows key workouts as done of due, never one blended percent', () => {
  const hero = read('src/app/components/progress/PeriodHeroCard.tsx');
  assert.match(hero, /keyWorkouts\.due > 0 \? ltr\(`\$\{keyWorkouts\.done\}\/\$\{keyWorkouts\.due\}`\) : '—'/);
  assert.doesNotMatch(hero, /planned workouts done|avgComplianceScore/);
  const volume = read('src/app/components/progress/VolumeCard.tsx');
  assert.doesNotMatch(volume, /avgComplianceScore/);
});

test('coach Today no longer shows a blended team number; scores live in the athlete and roster views', () => {
  const hub = read('src/app/screens/PlanningDashboard.tsx');
  assert.doesNotMatch(hub, /Team compliance/);
  assert.doesNotMatch(hub, /teamCompliance/);
});

test('roster has separate Done and On target columns and group numbers', () => {
  const roster = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(roster, /adherence: t\('Done'\),\s*compliance: t\('On target'\),/);
  assert.match(roster, /case 'adherence': return <td key=\{id\}><RosterAdherence row=\{row\} \/><\/td>;\s*case 'compliance': return <td key=\{id\}><RosterExecution row=\{row\} \/><\/td>;/);
  assert.match(roster, /<PlanScoresInline scores=\{groupScores\(selectedRosterGroup\)\} \/>/);
  assert.doesNotMatch(roster, /RosterCompliance|formatCompliance\(selectedRosterGroup/);
});

test('coach athlete view shows the week as done and on target', () => {
  const insights = read('src/app/components/coach/athlete-view/AthletePerformancePanel.tsx');
  assert.match(insights, /adherenceRate: data\?\.adherenceRate,\s*executionScore: data\?\.avgComplianceScore,/);
  assert.doesNotMatch(insights, /toCompliancePercent\(data\?\.avgComplianceScore\)/);
});

test('group cards show done and on target for each group (members are in the roster)', () => {
  const groups = read('src/app/screens/PlanningGroups.tsx');
  assert.match(groups, /adherenceRate: group\.adherence,\s*executionScore: group\.compliance,/);
  assert.doesNotMatch(groups, /% compliance this week|label="Compliance"/);
});

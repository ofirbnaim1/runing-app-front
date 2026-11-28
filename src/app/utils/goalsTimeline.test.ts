import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { GoalItemDto } from '../api/goals';
import { describeGoalCountdown, describeGoalFacts, goalCountdownParts, goalHorizon, goalPriorityTone, goalSpanDays, goalTargetPace, normalizeGoalPriority, pickNearestGoal, sortGoalsForTimeline } from './goalsTimeline.ts';

const goal = (id: string, date: string, priority: 'A' | 'B' | 'C', over: Partial<GoalItemDto> = {}): GoalItemDto => ({
  goalId: id, source: 'calendar_race', name: id, date, distanceKm: 10, targetTime: '45:00', targetTimeSeconds: 2700,
  priority, status: 'confirmed', daysUntil: 10, isPast: false, canEdit: true, ...over,
});

test('three goals sort on a timeline: upcoming by date, then past newest first', () => {
  const sorted = sortGoalsForTimeline([
    goal('b', '2027-03-01', 'B'),
    goal('old', '2026-05-01', 'C', { isPast: true, daysUntil: -170 }),
    goal('a', '2027-05-10', 'A'),
    goal('c', '2026-12-01', 'C'),
  ]);
  assert.deepEqual(sorted.map((item) => item.goalId), ['c', 'b', 'a', 'old']);
});

test('priorities map to tones and unknown values fall back to C', () => {
  assert.equal(goalPriorityTone('A'), 'brand');
  assert.equal(goalPriorityTone('B'), 'planned');
  assert.equal(goalPriorityTone('C'), 'neutral');
  assert.equal(normalizeGoalPriority('Z'), 'C');
});

test('facts list the date, distance and target time', () => {
  const facts = describeGoalFacts(goal('a', '2027-05-10', 'A', { distanceKm: 21.0975 }));
  assert.equal(facts.length, 4);
  assert.equal(facts[1], '21.1 km');
  assert.equal(facts[2], 'Target 45:00');
  // 2026-11-01: the target pace sits right after the target time (45:00 over 21.1 km = 2:08 per km).
  assert.match(facts[3], /2:08\D+\/km/);
  assert.match(describeGoalFacts(goal('t', '2027-05-10', 'A'))[3], /4:30\D+\/km/);
  assert.equal(describeGoalFacts(goal('n', '2027-05-10', 'A', { distanceKm: null })).length, 2);
  assert.equal(describeGoalFacts(goal('x', '2027-05-10', 'B', { distanceKm: null, targetTime: null })).length, 1);
});

test('the goals card is on the athlete You screen and the coach athlete view', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('../screens/Me.tsx'), /<GoalsTimelineCard\s+source=\{\{ role: 'athlete' \}\}/);
  assert.match(read('../components/coach/athlete-view/AthleteGoalsRacesSection.tsx'), /useGoalsState/);
  assert.match(read('../components/goals/GoalsTimelineCard.tsx'), /Training paces for goal A/);
});

test('the main goals card has no priority line; the goals list and the coach view keep it', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const card = read('../components/goals/GoalsTimelineCard.tsx');
  assert.match(card, /<GoalRow key=\{item\.goalId\}[^>]*showPriorityHint=\{false\}/);
  assert.match(card, /showPriorityHint \? \[goalPriorityHint\(priority\)\] : \[\]/);
  assert.doesNotMatch(read('../components/coach/athlete-view/AthleteGoalsRacesSection.tsx'), /showPriorityHint/);
  assert.match(read('../components/goals/GoalsManageSheet.tsx'), /goalPriorityHint\(priority\), \.\.\.describeGoalFacts\(item\)/);
});

test('the Home card picks the nearest goal still ahead, today included', () => {
  assert.equal(pickNearestGoal([
    goal('later', '2027-03-01', 'A', { daysUntil: 130 }),
    goal('old', '2026-05-01', 'C', { isPast: true, daysUntil: -170 }),
    goal('soon', '2026-11-01', 'C', { daysUntil: 13 }),
  ])?.goalId, 'soon');
  assert.equal(pickNearestGoal([goal('today', '2026-10-19', 'B', { daysUntil: 0 })])?.goalId, 'today');
  assert.equal(pickNearestGoal([goal('old', '2026-05-01', 'A', { isPast: true, daysUntil: -170 })]), null);
  assert.equal(pickNearestGoal([]), null);
});

test('the countdown shows days up to three weeks, then whole weeks, and Today on the day', () => {
  assert.equal(goalCountdownParts(0).today, true);
  assert.equal(goalCountdownParts(1).value, '1');
  assert.equal(goalCountdownParts(21).value, '21');
  assert.equal(goalCountdownParts(22).value, '3');
  assert.equal(goalCountdownParts(130).value, '18');
});

test('the target pace comes from the target time over the distance', () => {
  assert.match(goalTargetPace(goal('a', '2027-01-01', 'A')) ?? '', /4:30/);
  assert.equal(goalTargetPace(goal('a', '2027-01-01', 'A', { targetTimeSeconds: null as unknown as number })), null);
});

test('the horizon text counts weeks, then days in the last three weeks, and race day', () => {
  assert.equal(goalHorizon(80, 84).text, '11 weeks to the race');
  assert.equal(goalHorizon(12, 84).text, '12 days to the race');
  assert.equal(goalHorizon(1, 84).text, 'One day to the race');
  assert.equal(goalHorizon(0, 84).text, 'Race day. Good luck!');
  assert.equal(goalHorizon(0, 84).today, true);
});

// 2026-11-01 owner: a tick per week while over ten days out; from ten days the line starts over with ten days.
test('the horizon: weeks counted back from the race, fixed while the dot moves to the flag', () => {
  const at = (daysUntil: number) => goalHorizon(daysUntil, 84).ticks.map((tick) => tick.at);
  assert.deepEqual(at(60), at(84));
  assert.deepEqual(at(21), at(22));
  assert.deepEqual(at(84), [7, 14, 21, 28, 35, 42, 49, 56, 63, 70, 77].map((day) => day / 84));
  const progress = [84, 60, 22, 21, 11].map((daysUntil) => goalHorizon(daysUntil, 84).progress);
  assert.equal(progress[0], 0);
  progress.slice(1).forEach((value, index) => assert.ok(value > progress[index], `the dot moves on (${index})`));
  assert.ok(goalHorizon(84, 84).ticks.every((tick) => !tick.passed && goalHorizon(84, 84).days === false));
});

test('the horizon: Haifa set today, 19 days out, is two week ticks with the dot at the start', () => {
  const line = goalHorizon(19, 19);
  assert.deepEqual(line.ticks.map((tick) => +tick.at.toFixed(3)), [0.263, 0.632]);
  assert.equal(line.progress, 0);
  assert.equal(goalHorizon(12, 19).ticks.filter((tick) => tick.passed).length, 1, 'a week passed, one tick');
});

test('the horizon: from ten days out the line starts over with a tick per day', () => {
  const ten = goalHorizon(10, 84);
  assert.equal(ten.days, true);
  assert.equal(ten.progress, 0, 'the dot is back at the start');
  assert.deepEqual(ten.ticks.map((tick) => +tick.at.toFixed(3)), [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]);
  assert.equal(goalHorizon(11, 84).days, false);
  const four = goalHorizon(4, 84);
  assert.equal(four.progress, 0.6);
  assert.equal(four.ticks.filter((tick) => tick.passed).length, 6);
  assert.deepEqual(goalHorizon(4, 5).ticks, four.ticks, 'a goal set a few days ahead counts the same ten days');
  const race = goalHorizon(0, 84);
  assert.equal(race.progress, 1);
  assert.ok(race.ticks.every((tick) => tick.passed));
});

test('the horizon: a far race ticks every two weeks, a missing set day starts today', () => {
  assert.ok(goalHorizon(120, 280).ticks.length <= 21);
  assert.equal(goalHorizon(30, 0).progress, 0);
});

test('the horizon span runs from the day the goal was set; an old goal without it starts today', () => {
  assert.equal(goalSpanDays({ date: '2026-12-20', daysUntil: 49, startDate: '2026-10-04' }), 77);
  assert.equal(goalSpanDays({ date: '2026-12-20', daysUntil: 49 }), 49);
  assert.equal(goalSpanDays({ date: '2026-12-20', daysUntil: 49, startDate: '2026-12-01' }), 49, 'never shorter than what is left');
});

test('the goal facts read date · distance · target', () => {
  const facts = describeGoalFacts(goal('m', '2027-01-08', 'A', { distanceKm: 42.2, targetTime: '3:15:00', targetTimeSeconds: 11700 }));
  assert.deepEqual(facts.slice(0, 3), ['08/01/2027', '42.2 km', 'Target 3:15:00']);
  assert.match(facts[3], /4:37\D+\/km/);
});

test('goal countdown: weeks and days from a week out, plain days under a week', () => {
  assert.equal(describeGoalCountdown(80), 'in 11 weeks and 3 days');
  assert.equal(describeGoalCountdown(14), 'in 2 weeks');
  assert.equal(describeGoalCountdown(8), 'in 1 week and 1 day');
  assert.equal(describeGoalCountdown(5), 'in 5 days');
  assert.equal(describeGoalCountdown(1), 'tomorrow');
  assert.equal(describeGoalCountdown(0), 'today');
  assert.equal(describeGoalCountdown(-3), '3 days ago');
});

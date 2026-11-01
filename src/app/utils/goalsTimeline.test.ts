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
  assert.equal(facts.length, 3);
  assert.equal(facts[1], '21.1 km');
  assert.equal(facts[2], 'Target 45:00');
  assert.equal(describeGoalFacts(goal('x', '2027-05-10', 'B', { distanceKm: null, targetTime: null })).length, 1);
});

test('the goals card is on the athlete You screen and the coach athlete view', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('../screens/Me.tsx'), /<GoalsTimelineCard\s+source=\{\{ role: 'athlete' \}\}/);
  assert.match(read('../screens/PlanningAthleteView.tsx'), /<GoalsTimelineCard/);
  assert.match(read('../components/goals/GoalsTimelineCard.tsx'), /Training paces for goal A/);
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

test('the horizon ticks stay put while the today dot moves from the day the goal was set to the flag', () => {
  const at = (daysUntil: number) => goalHorizon(daysUntil, 84).ticks.map((tick) => tick.at);
  assert.deepEqual(at(60), at(84));
  // The old line switched from weeks to days between 22 and 21 days out.
  assert.deepEqual(at(21), at(22));
  assert.deepEqual(at(3), at(84));
  const progress = [84, 60, 22, 21, 7, 3, 0].map((daysUntil) => goalHorizon(daysUntil, 84).progress);
  assert.equal(progress[0], 0);
  assert.equal(progress.at(-1), 1);
  progress.slice(1).forEach((value, index) => assert.ok(value > progress[index], `the dot moves on (${index})`));
});

test('the horizon: weekly ticks, then the last week as a fifth of the line by the flag with a tick per day', () => {
  const line = goalHorizon(19, 84);
  const weeks = line.ticks.filter((tick) => !tick.day);
  const days = line.ticks.filter((tick) => tick.day);
  assert.equal(weeks.length, 11, 'weeks 1..10 and the start of the last week');
  assert.equal(days.length, 6, 'six day ticks split the last week into seven');
  assert.ok(Math.abs(weeks.at(-1)!.at - 0.8) < 1e-9);
  assert.equal(weeks.filter((tick) => tick.passed).length, 9, '65 days in: nine weeks passed');
  assert.equal(days.filter((tick) => tick.passed).length, 0);
  const raceWeek = goalHorizon(3, 84);
  assert.equal(raceWeek.ticks.filter((tick) => tick.day && tick.passed).length, 4);
  assert.ok(raceWeek.progress > 0.8 && raceWeek.progress < 1);
  assert.ok(goalHorizon(0, 84).ticks.every((tick) => tick.passed));
});

test('the horizon: a far race ticks every two weeks, a goal set under two weeks ahead is days only', () => {
  const far = goalHorizon(120, 280).ticks.filter((tick) => !tick.day);
  assert.ok(far.length <= 21, `far race ticks: ${far.length}`);
  const short = goalHorizon(5, 10);
  assert.equal(short.ticks.length, 9);
  assert.ok(short.ticks.every((tick) => tick.day));
  assert.equal(short.progress, 0.5);
  assert.equal(goalHorizon(30, 0).progress, 0, 'a missing set day starts today');
});

test('the horizon span runs from the day the goal was set; an old goal without it starts today', () => {
  assert.equal(goalSpanDays({ date: '2026-12-20', daysUntil: 49, startDate: '2026-10-04' }), 77);
  assert.equal(goalSpanDays({ date: '2026-12-20', daysUntil: 49 }), 49);
  assert.equal(goalSpanDays({ date: '2026-12-20', daysUntil: 49, startDate: '2026-12-01' }), 49, 'never shorter than what is left');
});

test('the goal facts read date · distance · target', () => {
  assert.deepEqual(describeGoalFacts(goal('m', '2027-01-08', 'A', { distanceKm: 42.2, targetTime: '3:15:00' })), ['08/01/2027', '42.2 km', 'Target 3:15:00']);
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

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { GoalItemDto } from '../api/goals';
import { describeGoalCountdown, describeGoalFacts, goalCountdownParts, goalHorizon, goalPriorityTone, goalTargetPace, normalizeGoalPriority, pickNearestGoal, sortGoalsForTimeline } from './goalsTimeline.ts';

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

test('the horizon line counts weeks, then days in the last three weeks, and stops at the flag on race day', () => {
  assert.deepEqual(goalHorizon(80), { text: '11 weeks to the race', ticks: 11, today: false });
  assert.deepEqual(goalHorizon(12), { text: '12 days to the race', ticks: 12, today: false });
  assert.equal(goalHorizon(1).text, 'One day to the race');
  assert.equal(goalHorizon(7 * 40).ticks, 26, 'a far race keeps the line calm');
  assert.deepEqual(goalHorizon(0), { text: 'Race day. Good luck!', ticks: 0, today: true });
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

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { GoalItemDto } from '../api/goals';
import { describeGoalFacts, goalPriorityTone, normalizeGoalPriority, sortGoalsForTimeline } from './goalsTimeline.ts';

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

test('the goals card is on the athlete profile and the coach athlete view', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('../screens/Profile.tsx'), /<GoalsTimelineCard\s+source=\{\{ role: 'athlete' \}\}/);
  assert.match(read('../screens/PlanningAthleteView.tsx'), /<GoalsTimelineCard/);
  assert.match(read('../components/goals/GoalsTimelineCard.tsx'), /Training paces for goal A/);
});

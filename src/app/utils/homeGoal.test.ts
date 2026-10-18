import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { buildGoalCountdown, summarizeGoalRow } from './homeGoal.ts';

const NOW = new Date(2026, 9, 15, 21, 45, 30);

test('the countdown is whole calendar days, never hours or seconds', () => {
  assert.deepEqual(buildGoalCountdown('2026-11-07', NOW), { status: 'upcoming', days: 23, text: '23 days to go' });
  // Late in the evening it is still one day, not "0 days 2 hours".
  assert.deepEqual(buildGoalCountdown('2026-10-16', NOW), { status: 'upcoming', days: 1, text: 'Tomorrow' });
  assert.deepEqual(buildGoalCountdown('2026-10-15', NOW), { status: 'today', days: 0, text: 'Today' });
  assert.deepEqual(buildGoalCountdown('15/10/2026', new Date(2026, 9, 1)), { status: 'upcoming', days: 14, text: '14 days to go' });
  assert.deepEqual(buildGoalCountdown('2026-10-01', NOW), { status: 'passed', days: -14, text: 'Goal date passed' });
});

test('a missing or unreadable goal date has no countdown', () => {
  assert.deepEqual(buildGoalCountdown('', NOW), { status: 'none', days: null, text: '' });
  assert.deepEqual(buildGoalCountdown(null, NOW), { status: 'none', days: null, text: '' });
  assert.deepEqual(buildGoalCountdown('next spring', NOW), { status: 'invalid', days: null, text: '' });
});

test('the collapsed row names the goal and the days left, or the records, or asks for a goal', () => {
  const countdown = buildGoalCountdown('2026-11-07', NOW);
  assert.equal(summarizeGoalRow({ goalName: 'Berlin Marathon', countdown, personalBestCount: 3 }), 'Berlin Marathon · 23 days to go');
  assert.equal(summarizeGoalRow({ goalName: '  ', countdown, personalBestCount: 0 }), '23 days to go');
  const none = buildGoalCountdown('', NOW);
  assert.equal(summarizeGoalRow({ goalName: 'Sub-50 10K', countdown: none, personalBestCount: 0 }), 'Sub-50 10K');
  assert.equal(summarizeGoalRow({ goalName: '', countdown: none, personalBestCount: 1 }), '1 personal best');
  assert.equal(summarizeGoalRow({ goalName: '', countdown: none, personalBestCount: 2 }), '2 personal bests');
  assert.equal(summarizeGoalRow({ goalName: '', countdown: none, personalBestCount: 0 }), 'Set a goal');
});

test('nothing on Home ticks, and Home shows no goal countdown', () => {
  const home = readFileSync(resolve(import.meta.dirname, '../screens/Home.tsx'), 'utf8');
  const row = readFileSync(resolve(import.meta.dirname, '../components/home/GoalRecordsRow.tsx'), 'utf8');
  for (const source of [home, row]) {
    assert.doesNotMatch(source, /setInterval|goalNow|seconds:/);
  }
  assert.doesNotMatch(home, /buildGoalCountdown/, 'the goal countdown lives on Me only');
});

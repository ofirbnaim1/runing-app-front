import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AthleteWorkoutListItemDto } from '../api/contracts.ts';
import { emailHash, isNewsAudience, upcomingPlannedIds } from './dynamicWarmupNews.ts';
import { hasDynamicWarmup } from '../components/planning/dynamic-warmup.ts';
import type { ResolvedWorkoutStep } from '../api/planning-contracts.ts';

const item = (id: string, date: string, extra: Partial<AthleteWorkoutListItemDto> = {}) =>
  ({ id, type: 'planned', status: 'scheduled', scheduledDate: date, assignedWorkoutId: id, ...extra } as AthleteWorkoutListItemDto);

test('the Home window is only for the owner athlete account for now, in any letter case', () => {
  assert.equal(isNewsAudience('ofirbnaim@gmail.com'), true);
  assert.equal(isNewsAudience(' OfirBnaim@Gmail.com '), true);
  assert.equal(isNewsAudience('ofir2880@gmail.com'), false);
  assert.equal(isNewsAudience('someone@example.com'), false);
  assert.equal(isNewsAudience(''), false);
  assert.equal(isNewsAudience(null), false);
  assert.match(emailHash('a@b.c'), /^[0-9a-f]{8}$/);
});

test('it leads to coming planned workouts that are not done, nearest first', () => {
  const items = [
    item('later', '2026-11-30'),
    item('past', '2026-11-20'),
    item('done', '2026-11-27', { status: 'completed' }),
    item('run', '2026-11-27', { type: 'activity' }),
    item('noid', '2026-11-27', { assignedWorkoutId: null }),
    item('today', '2026-11-26T05:00:00Z'),
    item('soon', '2026-11-27'),
  ];
  assert.deepEqual(upcomingPlannedIds(items, '2026-11-26'), ['today', 'soon', 'later']);
  assert.deepEqual(upcomingPlannedIds(items, '2026-11-26', 1), ['today']);
});

test('a workout warms up when any step or a repeat inside has a warm-up', () => {
  const s = (stepType: string, children: object[] = []) => ({ stepType, children } as unknown as ResolvedWorkoutStep);
  assert.equal(hasDynamicWarmup([s('run'), s('warmup')]), true);
  assert.equal(hasDynamicWarmup([s('repeat', [s('WarmUp')])]), true);
  assert.equal(hasDynamicWarmup([s('run'), s('cooldown')]), false);
  assert.equal(hasDynamicWarmup(null), false);
});

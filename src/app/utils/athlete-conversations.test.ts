import assert from 'node:assert/strict';
import test from 'node:test';
import type { CoachConversationDto } from '../api/contracts';
import { athleteThreads, defaultThread, threadWorkoutType, unreadThreadCount } from './athlete-conversations.ts';

const item = (id: string, email: string, at: string, unread = 0, count = 1, title: string | null = 'EASY·10K'): CoachConversationDto => ({
  threadKey: id, kind: 'assignment', workoutId: id, athleteId: 'a', athleteEmail: email, athleteName: 'Y', workoutTitle: title, workoutDate: '2026-11-01',
  lastMessage: { preview: count ? 'hi' : '', authorRole: 'athlete', authorName: 'Y', createdAt: at }, lastActivityAt: at, commentCount: count, unreadCount: unread,
});

test('shows only this athlete\'s threads that have messages, newest message first', () => {
  const list = athleteThreads([
    item('old', 'y@x.com', '2026-10-01T10:00:00Z'),
    item('other', 'z@x.com', '2026-11-02T10:00:00Z'),
    item('empty', 'y@x.com', '2026-11-02T11:00:00Z', 0, 0),
    item('new', 'Y@x.com', '2026-10-30T10:00:00Z'),
  ], 'y@x.com');
  assert.deepEqual(list.map((row) => row.workoutId), ['new', 'old']);
});

test('unread badge count and default thread (first unread, else newest)', () => {
  const list = athleteThreads([item('a', 'y@x.com', '2026-11-02T10:00:00Z'), item('b', 'y@x.com', '2026-10-30T10:00:00Z', 2)], 'y@x.com');
  assert.equal(unreadThreadCount(list), 1);
  assert.equal(defaultThread(list)?.workoutId, 'b');
  assert.equal(defaultThread(athleteThreads([item('a', 'y@x.com', '2026-11-02T10:00:00Z')], 'y@x.com'))?.workoutId, 'a');
  assert.equal(defaultThread([]), null);
});

test('workout type from the code prefix or the name', () => {
  assert.equal(threadWorkoutType('INTV·5×1.5K'), 'intervals');
  assert.equal(threadWorkoutType('THR·3×2K@T'), 'tempo');
  assert.equal(threadWorkoutType(null), 'other');
});

test('thread day label is the short weekday form', async () => {
  const { threadDayLabel } = await import('./athlete-conversations.ts');
  assert.equal(threadDayLabel('2026-11-01'), 'א׳ 1.11');
  assert.equal(threadDayLabel(null), '');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import type { WorkoutCommentDto } from '../api/contracts';
import {
  COACH_QUICK_REPLIES,
  COMMENT_MAX,
  buildThreadRows,
  buildUnreadIndex,
  canEditComment,
  canSendComment,
  discardOptimistic,
  editMinutesLeft,
  failOptimistic,
  formatCommentClock,
  formatCommentDay,
  formatCommentTime,
  makeOptimisticMessage,
  mergeServerComments,
  resolveOptimistic,
  retryOptimistic,
  validateComment,
} from './workoutThread.ts';

const NOW = new Date('2026-10-15T12:00:00Z');

function comment(id: string, createdAt: string, extra: Partial<WorkoutCommentDto> = {}): WorkoutCommentDto {
  return { id, authorRole: 'coach', authorName: 'Dan', text: `msg ${id}`, createdAt, isMine: false, ...extra };
}

test('validateComment trims, rejects blanks and enforces the 1000 character limit', () => {
  assert.deepEqual(validateComment('  hello  '), { ok: true, text: 'hello' });
  assert.equal(validateComment('   ').ok, false);
  assert.equal(validateComment(null).ok, false);
  assert.equal(validateComment('x'.repeat(COMMENT_MAX)).ok, true);
  assert.equal(validateComment(` ${'x'.repeat(COMMENT_MAX)} `).ok, true);
  assert.equal(validateComment('x'.repeat(COMMENT_MAX + 1)).ok, false);
  assert.equal(canSendComment(' a '), true);
  assert.equal(canSendComment(''), false);
});

test('the 15 minute edit window closes exactly at canEditUntil and only for own, saved messages', () => {
  const own = comment('a', '2026-10-15T11:50:00Z', { isMine: true, canEditUntil: '2026-10-15T12:05:00Z' });
  assert.equal(canEditComment(own, NOW), true);
  assert.equal(canEditComment(own, new Date('2026-10-15T12:05:00Z')), true);
  assert.equal(canEditComment(own, new Date('2026-10-15T12:05:01Z')), false);
  assert.equal(editMinutesLeft(own, NOW), 5);
  assert.equal(editMinutesLeft(own, new Date('2026-10-15T12:10:00Z')), 0);
  assert.equal(canEditComment({ ...own, isMine: false }, NOW), false);
  assert.equal(canEditComment({ ...own, status: 'sending' }, NOW), false);
  assert.equal(canEditComment({ ...own, canEditUntil: null }, NOW), false);
});

test('optimistic send: sending, failed, retry, saved and discarded', () => {
  const viewer = { role: 'athlete', name: 'Dana' };
  const sending = makeOptimisticMessage('  Can I swap?  ', viewer, NOW, 'c1');
  assert.equal(sending.status, 'sending');
  assert.equal(sending.text, 'Can I swap?');
  assert.equal(sending.isMine, true);
  assert.equal(sending.authorRole, 'athlete');

  const failed = failOptimistic([sending], 'c1', 'Not sent');
  assert.equal(failed[0].status, 'failed');
  assert.equal(failed[0].error, 'Not sent');
  const retried = retryOptimistic(failed, 'c1');
  assert.equal(retried[0].status, 'sending');
  assert.equal(retried[0].error, undefined);

  const saved = comment('srv-1', '2026-10-15T12:00:01Z', { isMine: true, authorRole: 'athlete', text: 'Can I swap?', canEditUntil: '2026-10-15T12:15:01Z' });
  const resolved = resolveOptimistic([comment('old', '2026-10-15T09:00:00Z'), retried[0]], 'c1', saved);
  assert.deepEqual(resolved.map((message) => message.id), ['old', 'srv-1']);
  assert.equal(resolved[1].status, undefined);
  assert.equal(resolved[1].clientId, undefined);

  assert.deepEqual(discardOptimistic(failed, 'c1'), []);
});

test('a reload keeps unsent messages after the server list and does not duplicate saved ones', () => {
  const pending = failOptimistic([makeOptimisticMessage('later', { role: 'coach', name: 'Dan' }, NOW, 'c9')], 'c9', 'Not sent');
  const merged = mergeServerComments(
    [comment('b', '2026-10-15T10:00:00Z'), comment('a', '2026-10-15T09:00:00Z'), comment('a', '2026-10-15T09:00:00Z')],
    pending,
  );
  assert.deepEqual(merged.map((message) => message.id), ['a', 'b', 'c9']);
});

test('rows group one author and place the unread divider before the first unread message of the other side', () => {
  const messages = [
    comment('1', '2026-10-15T09:00:00Z', { isMine: true, authorRole: 'athlete' }),
    comment('2', '2026-10-15T09:01:00Z', { isMine: true, authorRole: 'athlete' }),
    comment('3', '2026-10-15T10:00:00Z'),
    comment('4', '2026-10-15T10:01:00Z'),
    comment('5', '2026-10-15T11:00:00Z', { isMine: true, authorRole: 'athlete' }),
  ];
  const rows = buildThreadRows(messages, 2);
  assert.deepEqual(rows.map((row) => row.showAuthor), [true, false, true, false, true]);
  assert.deepEqual(rows.map((row) => row.showUnreadDivider), [false, false, true, false, false]);
  assert.equal(buildThreadRows(messages, 0).some((row) => row.showUnreadDivider), false);
  // A long gap starts a new header even for the same author.
  const gap = buildThreadRows([comment('a', '2026-10-15T09:00:00Z'), comment('b', '2026-10-15T09:30:00Z')], 0);
  assert.deepEqual(gap.map((row) => row.showAuthor), [true, true]);
  // Only the last bubble of a group carries the tail; a new day starts a separator and a new group.
  assert.deepEqual(rows.map((row) => row.endsGroup), [false, true, false, true, true]);
  assert.deepEqual(rows.map((row) => row.startsDay), [true, false, false, false, false]);
  const days = buildThreadRows([comment('a', '2026-10-14T12:00:00Z'), comment('b', '2026-10-15T09:00:00Z')], 0);
  assert.deepEqual(days.map((row) => row.startsDay), [true, true]);
});

test('day separators and the clock inside a bubble', () => {
  setLang('en');
  assert.equal(formatCommentDay('2026-10-15T09:00:00Z', NOW), 'Today');
  assert.equal(formatCommentDay('2026-10-14T09:00:00Z', NOW), 'Yesterday');
  assert.match(formatCommentDay('2026-10-12T09:00:00Z', NOW), /^[A-Z][a-z]+day$/);
  assert.match(formatCommentClock('2026-10-15T09:05:00Z'), /^\d{2}:\d{2}$/);
  setLang('he');
  assert.equal(formatCommentDay('2026-10-15T09:00:00Z', NOW), 'היום');
  assert.equal(formatCommentDay('2026-10-14T09:00:00Z', NOW), 'אתמול');
});

test('relative time reads naturally in English and Hebrew', () => {
  setLang('en');
  assert.equal(formatCommentTime('2026-10-15T11:59:40Z', NOW), 'Just now');
  assert.equal(formatCommentTime('2026-10-15T11:55:00Z', NOW), '5 minutes ago');
  assert.equal(formatCommentTime('2026-10-15T09:00:00Z', NOW), '3 hours ago');
  assert.match(formatCommentTime('2026-10-14T09:00:00Z', NOW), /^yesterday /);
  assert.equal(formatCommentTime('not a date', NOW), '');
  setLang('he');
  try {
    assert.equal(formatCommentTime('2026-10-15T11:55:00Z', NOW), 'לפני 5 דקות');
    assert.equal(formatCommentTime('2026-10-15T11:59:40Z', NOW), 'הרגע');
    assert.match(formatCommentTime('2026-10-14T09:00:00Z', NOW), /^אתמול /);
  } finally {
    setLang('en');
  }
});

test('the unread index matches a workout by its assignment or its run', () => {
  const index = buildUnreadIndex([
    { threadKey: 'w:aw-1', kind: 'assignment', id: 'aw-1', lastCommentAt: '2026-10-15T09:00:00Z' },
    { threadKey: 'a:run-9', kind: 'activity', id: 'run-9', lastCommentAt: '2026-10-15T09:00:00Z' },
  ]);
  assert.equal(index.count, 2);
  assert.equal(index.has({ assignedWorkoutId: 'aw-1' }), true);
  assert.equal(index.has({ activityId: 'run-9' }), true);
  assert.equal(index.has({ activityId: 'run-1', assignedWorkoutId: 'aw-1' }), true);
  assert.equal(index.has({ activityId: 'run-1' }), false);
  assert.equal(buildUnreadIndex(null).count, 0);
});

test('coach quick replies are short', () => {
  assert.ok(COACH_QUICK_REPLIES.length >= 3);
  assert.ok(COACH_QUICK_REPLIES.every((reply) => reply.length <= 40));
});

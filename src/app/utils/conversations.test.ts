import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { CoachConversationItemDto } from '../api/contracts';
import {
  CONVERSATIONS_PATH,
  buildConversationUrl,
  conversationTitle,
  countUnreadConversations,
  lastMessageText,
  markRowRead,
  normalizeUnread,
  parseConversationRef,
  refOf,
  sortConversations,
  workoutRouteFor,
} from './conversations.ts';

const row = (over: Partial<CoachConversationItemDto>): CoachConversationItemDto => ({
  threadKey: 'w:aw-1', kind: 'assignment', workoutId: 'aw-1', athleteId: 'ath-1', athleteEmail: 'dana@example.com', athleteName: 'Dana',
  workoutTitle: 'Tempo 8K', workoutDate: '2026-10-16',
  lastMessage: { preview: 'Can we move it?', authorRole: 'athlete', authorName: 'Dana', createdAt: '2026-10-15T06:35:00Z' },
  lastActivityAt: '2026-10-15T06:35:00Z', commentCount: 3, unreadCount: 0, ...over,
});

test('buildConversationUrl and parseConversationRef round-trip, odd input falls back to the plain inbox', () => {
  const url = buildConversationUrl({ athleteEmail: 'dana+x@example.com', kind: 'activity', id: 'a 1' });
  assert.ok(url.startsWith(`${CONVERSATIONS_PATH}?`));
  assert.deepEqual(parseConversationRef(url.split('?')[1]), { athleteEmail: 'dana+x@example.com', kind: 'activity', id: 'a 1' });
  assert.equal(buildConversationUrl(), CONVERSATIONS_PATH);
  assert.equal(buildConversationUrl({ athleteEmail: 'a@b.c', kind: 'bogus' as never, id: '1' }), CONVERSATIONS_PATH);
  assert.equal(parseConversationRef('athleteEmail=a@b.c&kind=assignment'), null);
  assert.equal(parseConversationRef('athleteEmail=a@b.c&kind=x&id=1'), null);
});

test('unread conversations come first, then the newest activity', () => {
  const sorted = sortConversations([
    row({ threadKey: 'old-read', workoutId: 'r1', lastActivityAt: '2026-10-17T10:00:00Z' }),
    row({ threadKey: 'old-unread', workoutId: 'u1', unreadCount: 1, lastActivityAt: '2026-10-10T10:00:00Z' }),
    row({ threadKey: 'new-unread', workoutId: 'u2', unreadCount: 2, lastActivityAt: '2026-10-16T10:00:00Z' }),
  ]);
  assert.deepEqual(sorted.map((item) => item.workoutId), ['u2', 'u1', 'r1']);
  assert.equal(countUnreadConversations(sorted), 2);
});

test('markRowRead clears only the opened conversation (email compared case-insensitively)', () => {
  const items = [row({ unreadCount: 2 }), row({ workoutId: 'aw-2', threadKey: 'w:aw-2', unreadCount: 1 })];
  const next = markRowRead(items, { athleteEmail: 'DANA@example.com', kind: 'assignment', id: 'aw-1' });
  assert.deepEqual(next.map((item) => item.unreadCount), [0, 1]);
  assert.equal(refOf(items[0]).id, 'aw-1');
});

test('an unnamed run is the single "unplanned" label; a coach message is prefixed', () => {
  assert.equal(conversationTitle({ workoutTitle: null }), 'Unplanned');
  assert.equal(conversationTitle({ workoutTitle: '  Long run ' }), 'Long run');
  assert.equal(lastMessageText(row({})), 'Can we move it?');
  assert.match(lastMessageText(row({ lastMessage: { preview: 'Rest', authorRole: 'coach', authorName: 'C', createdAt: '' } })), /Rest/);
});

test('workoutRouteFor opens the planned workout or the run with the athlete in the route state', () => {
  const back = { to: '/planning/conversations', label: 'Conversations' };
  const planned = workoutRouteFor(row({}), back);
  assert.equal(planned.to, '/workouts/scheduled/aw-1');
  assert.equal(planned.state.athleteEmail, 'dana@example.com');
  assert.deepEqual(planned.state.backNavigation, back);
  const run = workoutRouteFor(row({ kind: 'activity', workoutId: 'g/9', workoutTitle: null }), back);
  assert.equal(run.to, '/workout/g%2F9');
});

test('normalizeUnread is a safe badge number', () => {
  assert.equal(normalizeUnread(3.9), 3);
  assert.equal(normalizeUnread(-1), 0);
  assert.equal(normalizeUnread('x'), 0);
  assert.equal(normalizeUnread(undefined), 0);
});

test('C2 wiring: API wrappers, route, top bar link and unread hook follow the backend contract', () => {
  const api = readFileSync('src/app/api/workout-threads.ts', 'utf8');
  assert.match(api, /apiClient\.get<CoachConversationsDto>\('\/api\/coach\/conversations'/);
  assert.match(api, /apiClient\.get<CoachConversationUnreadCountDto>\('\/api\/coach\/conversations\/unread-count'\)/);
  const routes = readFileSync('src/app/routes.tsx', 'utf8');
  assert.match(routes, /path: "\/planning\/conversations",\s*element: <CoachRoute><PlanningConversations \/><\/CoachRoute>/);
  assert.match(routes, /useCoachUnreadConversations\(/);
  const bar = readFileSync('src/app/components/shell/CoachTopBar.tsx', 'utf8');
  assert.match(bar, /inboxTo = CONVERSATIONS_PATH/);
  const screen = readFileSync('src/app/screens/PlanningConversations.tsx', 'utf8');
  assert.match(screen, /<BottomSheet/);
  assert.match(screen, /WorkoutThreadSection/);
  assert.doesNotMatch(screen, /<select|rounded-xl border bg-white\/5/);
});

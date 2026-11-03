import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { CoachConversationDto } from '../api/contracts';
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

const row = (over: Partial<CoachConversationDto>): CoachConversationDto => ({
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

test('C2 wiring: API wrappers and route follow the backend contract', () => {
  const api = readFileSync('src/app/api/workout-threads.ts', 'utf8');
  assert.match(api, /apiClient\.get<CoachConversationsResponseDto>\('\/api\/coach\/conversations'/);
  assert.match(api, /apiClient\.get<CoachConversationsUnreadCountDto>\('\/api\/coach\/conversations\/unread-count'\)/);
  const routes = readFileSync('src/app/routes.tsx', 'utf8');
  assert.match(routes, /path: "\/planning\/conversations",\s*element: <CoachRoute><PlanningConversations \/><\/CoachRoute>/);
  const screen = readFileSync('src/app/screens/PlanningConversations.tsx', 'utf8');
  assert.match(screen, /<BottomSheet/);
  assert.match(screen, /WorkoutThreadSection/);
  assert.doesNotMatch(screen, /<select|rounded-xl border bg-white\/5/);
});

test('the athlete Messages list shows a photo as a word and marks the athlete own last message', async () => {
  const { athleteLastMessageText } = await import('./conversations.ts');
  const message = (preview: string, authorRole: string) => ({ lastMessage: { preview, authorRole } } as unknown as CoachConversationDto);
  assert.equal(athleteLastMessageText(message('תמונה', 'coach')), '📷 A photo');
  assert.equal(athleteLastMessageText(message('צילום מסך', 'coach')), '📷 A photo');
  assert.equal(athleteLastMessageText(message('Nice run', 'coach')), 'Nice run');
  assert.match(athleteLastMessageText(message('Thanks', 'athlete')), /Thanks/);
  assert.notEqual(athleteLastMessageText(message('Thanks', 'athlete')), 'Thanks');
});

test('a chat row shows the time today, Yesterday, then day.month (with the year only in another year)', async () => {
  const { formatChatTime } = await import('./conversations.ts');
  const now = new Date(2026, 9, 26, 18, 0);
  assert.equal(formatChatTime(new Date(2026, 9, 26, 7, 5).toISOString(), now), '07:05');
  assert.equal(formatChatTime(new Date(2026, 9, 25, 23, 0).toISOString(), now), 'Yesterday');
  assert.equal(formatChatTime(new Date(2026, 9, 20, 9, 0).toISOString(), now), '20.10');
  assert.equal(formatChatTime(new Date(2025, 2, 3, 9, 0).toISOString(), now), '3.3.25');
  assert.equal(formatChatTime('', now), '');
});

test('the Messages search keeps the workouts whose name has the words', async () => {
  const { filterConversationsByWorkout } = await import('./conversations.ts');
  const items = [row({ workoutTitle: 'INTV · 4×(800+1m)' }), row({ workoutTitle: 'EASY · 8K@E' })];
  assert.equal(filterConversationsByWorkout(items, '').length, 2);
  assert.deepEqual(filterConversationsByWorkout(items, ' easy ').map((item) => item.workoutTitle), ['EASY · 8K@E']);
});

test('a conversation opens the athlete run or planned workout, with a way back to Messages', async () => {
  const { athleteWorkoutRoute } = await import('./conversations.ts');
  const back = { to: '/messages', label: 'Messages' };
  assert.equal(athleteWorkoutRoute(row({ kind: 'activity', workoutId: 'a 1' }), back).to, '/workout/a%201');
  assert.equal(athleteWorkoutRoute(row({ kind: 'assignment', workoutId: 'aw-1' }), back).to, '/workouts/scheduled/aw-1');
  // A planned workout that was run opens the run, not the plan.
  assert.equal(athleteWorkoutRoute(row({ kind: 'assignment', workoutId: 'aw-1', activityId: 'act 9' }), back).to, '/workout/act%209');
});

test('the athlete Messages screen lists conversations with search, unread counters and a full-screen conversation', () => {
  const screen = readFileSync(new URL('../screens/Messages.tsx', import.meta.url), 'utf8');
  assert.match(screen, /fetchAthleteConversations\(athleteEmail, LIST_LIMIT\)/);
  assert.match(screen, /filterConversationsByWorkout\(sorted, query\)/);
  assert.match(screen, /<WorkoutThreadSection[\s\S]*fullScreen/);
  // The open conversation lives in the URL (?thread=kind:id), so the phone's back gesture closes it.
  assert.match(screen, /THREAD_PARAM = 'thread'/);
  assert.match(screen, /<ConversationHeader/);
  assert.match(screen, /data-testid="messages-split"/);
  assert.doesNotMatch(screen, /BottomSheet/);
  assert.match(screen, /announceConversationsChanged\(\)/);
  const routes = readFileSync(new URL('../routes.tsx', import.meta.url), 'utf8');
  assert.match(routes, /\/messages/);
});

test('the Messages tab counts messages, and a thread without a count still counts as one', async () => {
  const { countUnreadMessages } = await import('./conversations.ts');
  assert.equal(countUnreadMessages([]), 0);
  assert.equal(countUnreadMessages([{ unreadCount: 3 }, { unreadCount: 0 }, { unreadCount: 2 }]), 6);
});

test('a feedback card as the last message reads "Feedback:" with the note, or the RPE without one', async () => {
  const { lastMessageText: coachText, athleteLastMessageText } = await import('./conversations.ts');
  const last = (preview: string, extra: Record<string, unknown>) => ({ lastMessage: { preview, authorRole: 'athlete', authorName: 'R', createdAt: '', ...extra } });
  assert.match(coachText(last('Heavy legs', { feedbackRpe: 7 })), /^(Feedback|משוב): Heavy legs$/);
  assert.match(coachText(last('', { feedbackRpe: 4 })), /^(Feedback|משוב): RPE 4/);
  assert.match(coachText(last('Knee', { feedbackRpe: 6, feedbackPain: true })), /⚠️ Knee/);
  // The athlete's own card keeps the "you wrote" prefix.
  assert.notEqual(athleteLastMessageText(last('Heavy legs', { feedbackRpe: 7 })), coachText(last('Heavy legs', { feedbackRpe: 7 })));
  assert.match(athleteLastMessageText(last('Heavy legs', { feedbackRpe: 7 })), /(Feedback|משוב): Heavy legs/);
});

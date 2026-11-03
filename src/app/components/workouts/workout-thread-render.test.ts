import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const NOW = new Date('2026-10-15T12:00:00Z');
const base = {
  id: 'c1', authorRole: 'coach', authorName: 'Dan Coach', text: 'Great work', createdAt: '2026-10-15T11:55:00Z', isMine: false,
};

test('thread bubbles are WhatsApp-style: tail on the first, time and ticks inside, menu instead of edit buttons', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/workouts/WorkoutThread.tsx');
    const render = (component: unknown, props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(component as never, props as never));

    const theirs = render(ui.CommentBubble, { message: base, showAuthor: true, now: NOW, onOpenMenu: () => undefined });
    assert.match(theirs, /data-author-role="coach"/);
    assert.match(theirs, /data-mine="false"/);
    assert.match(theirs, /Dan Coach/);
    assert.match(theirs, /g-bubble-theirs/);
    assert.match(theirs, /g-bubble-tail/);
    assert.match(theirs, /max-w-\[80%\]/);
    assert.match(theirs, />\d{2}:\d{2}<\/time>/);
    assert.match(theirs, /data-testid="comment-more"/);
    assert.doesNotMatch(theirs, /read-receipt/);
    // An athlete's view hides the name (the header names the coach); a later bubble of a group has no tail.
    assert.doesNotMatch(render(ui.CommentBubble, { message: base, showAuthor: true, showName: false, now: NOW }), /Dan Coach/);
    assert.doesNotMatch(render(ui.CommentBubble, { message: base, showAuthor: false, now: NOW }), /g-bubble-tail/);

    const own = { ...base, id: 'c2', authorRole: 'athlete', isMine: true, canEditUntil: '2026-10-15T12:05:00Z' };
    const mine = render(ui.CommentBubble, { message: own, showAuthor: true, now: NOW });
    assert.match(mine, /data-mine="true"/);
    assert.match(mine, /g-bubble-mine/);
    assert.doesNotMatch(mine, /Dan Coach/);
    assert.match(mine, /data-testid="read-receipt-sent"/);
    // Edit/delete live in the long-press menu now, never as buttons under the bubble.
    assert.doesNotMatch(mine, /Edit message|Delete message|עריכת הודעה|מחיקת הודעה/);
    assert.match(render(ui.CommentBubble, { message: own, showAuthor: true, now: NOW, read: true }), /data-testid="read-receipt-read"/);

    const quoted = render(ui.CommentBubble, {
      message: { ...own, replyTo: { id: 'c1', authorRole: 'coach', authorName: 'Dan Coach', text: 'How did it feel?', hasImage: false, isMine: false }, reactions: [{ emoji: '🔥', count: 2, mine: true }] },
      showAuthor: false,
      now: NOW,
    });
    assert.match(quoted, /data-testid="comment-quote"/);
    assert.match(quoted, /How did it feel\?/);
    assert.match(quoted, /data-testid="comment-reactions"/);
    assert.match(quoted, /🔥/);
    assert.match(quoted, /aria-pressed="true"/);

    const failed = render(ui.CommentBubble, {
      message: { ...base, id: 'local-1', clientId: 'local-1', authorRole: 'athlete', isMine: true, status: 'failed', error: 'Not sent' },
      showAuthor: false,
      now: NOW,
      onOpenMenu: () => undefined,
    });
    assert.match(failed, /role="alert"/);
    assert.match(failed, /Try again|לנסות שוב/);
    assert.match(failed, /Discard message|ביטול ההודעה/);
    assert.doesNotMatch(failed, /comment-more/);

    const sending = render(ui.CommentBubble, { message: { ...base, id: 'local-2', status: 'sending', isMine: true }, showAuthor: false, now: NOW });
    assert.match(sending, /Sending…|שולח…/);
    assert.match(sending, /opacity-75/);

    const quick = render(ui.QuickReplies, { onPick: () => undefined });
    assert.match(quick, /Great job!|כל הכבוד!/);
    assert.match(quick, /role="group"/);
    assert.match(quick, /overflow-x-auto/);
  } finally {
    await server.close();
  }
});

test('the run feedback card: which run (a link to it), RPE, pain and the note; quoting it names the feedback', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/workouts/WorkoutThread.tsx');
    const router = await server.ssrLoadModule('react-router');
    const render = (component: unknown, props: Record<string, unknown>, path = '/planning/conversations') =>
      renderToStaticMarkup(createElement(router.MemoryRouter, { initialEntries: [path] }, createElement(component as never, props as never)));

    const card = {
      ...base,
      id: 'feedback', authorRole: 'athlete', authorName: 'Runner', text: 'Legs felt heavy', isMine: false,
      feedback: { activityId: 'act-1', runTitle: 'Morning Run', runDate: '2026-10-15', rpe: 7, pain: true, painNote: 'left knee', painPoints: [] },
    };
    const html = render(ui.CommentBubble, { message: card, showAuthor: true, now: NOW, onOpenMenu: () => undefined, athleteEmail: 'runner@example.com' });
    assert.match(html, /data-comment-id="feedback"/);
    assert.match(html, /g-bubble-feedback/);
    assert.match(html, /data-testid="feedback-card"/);
    assert.match(html, /Run feedback|משוב על הריצה/);
    // Always linked to its run: name · day, opening the run page.
    assert.match(html, /href="\/workout\/act-1"/);
    assert.match(html, /Morning Run · 15\.10/);
    assert.match(html, /RPE 7/);
    assert.match(html, /left knee/);
    assert.match(html, /Legs felt heavy/);

    // An unnamed run is "לא מתוכנן"; on the run page itself the line is plain text, not a link.
    const unnamed = render(ui.CommentBubble, { message: { ...card, feedback: { ...card.feedback, runTitle: null, pain: false } }, showAuthor: true, now: NOW }, '/workout/act-1');
    assert.match(unnamed, /Unplanned · 15\.10|לא מתוכנן · 15\.10/);
    assert.doesNotMatch(unnamed, /href="\/workout\/act-1"/);
    assert.doesNotMatch(unnamed, /left knee/);

    const reply = render(ui.CommentBubble, {
      message: { ...base, id: 'c9', isMine: true, replyTo: { id: 'feedback', authorRole: 'athlete', authorName: 'Runner', text: 'Legs felt heavy', hasImage: false, isMine: false, feedbackRpe: 7 } },
      showAuthor: true,
      now: NOW,
    });
    assert.match(reply, /(Run feedback|משוב על הריצה) · RPE 7/);
  } finally {
    await server.close();
  }
});

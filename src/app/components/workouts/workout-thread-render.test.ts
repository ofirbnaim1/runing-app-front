import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const NOW = new Date('2026-10-15T12:00:00Z');
const base = {
  id: 'c1', authorRole: 'coach', authorName: 'Dan Coach', text: 'Great work', createdAt: '2026-10-15T11:55:00Z', isMine: false,
};

test('thread bubbles are WhatsApp-style: clock inside, other side named, own unnamed, edit only inside the window', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/workouts/WorkoutThread.tsx');
    const render = (component: unknown, props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(component as never, props as never));

    const theirs = render(ui.CommentBubble, { message: base, showAuthor: true, now: NOW });
    assert.match(theirs, /data-author-role="coach"/);
    assert.match(theirs, /data-mine="false"/);
    assert.match(theirs, /Dan Coach/);
    assert.match(theirs, /Coach<\/span>/);
    assert.match(theirs, /g-bubble-theirs/);
    assert.match(theirs, /rounded-ee-\[6px\]/);
    assert.match(theirs, />\d{2}:\d{2}<\/time>/);
    // An athlete's view hides the name (the header names the coach).
    assert.doesNotMatch(render(ui.CommentBubble, { message: base, showAuthor: true, showName: false, now: NOW }), /Dan Coach/);
    assert.doesNotMatch(theirs, /<button/);

    const mine = render(ui.CommentBubble, {
      message: { ...base, id: 'c2', authorRole: 'athlete', isMine: true, canEditUntil: '2026-10-15T12:05:00Z' },
      showAuthor: true,
      now: NOW,
    });
    assert.match(mine, /data-mine="true"/);
    assert.match(mine, /g-bubble-mine/);
    assert.doesNotMatch(mine, /Dan Coach/);
    assert.doesNotMatch(mine, /✓|read-receipt/);
    assert.match(mine, /aria-label="Edit message"/);
    assert.match(mine, /aria-label="Delete message"/);

    const closed = render(ui.CommentBubble, {
      message: { ...base, id: 'c3', authorRole: 'athlete', isMine: true, canEditUntil: '2026-10-15T11:59:00Z' },
      showAuthor: false,
      now: NOW,
    });
    assert.doesNotMatch(closed, /Edit message/);
    assert.doesNotMatch(closed, /g-avatar/);

    const failed = render(ui.CommentBubble, {
      message: { ...base, id: 'local-1', clientId: 'local-1', authorRole: 'athlete', isMine: true, status: 'failed', error: 'Not sent' },
      showAuthor: false,
      now: NOW,
    });
    assert.match(failed, /role="alert"/);
    assert.match(failed, /Try again/);
    assert.match(failed, /Discard message/);

    const sending = render(ui.CommentBubble, { message: { ...base, id: 'local-2', status: 'sending', isMine: true }, showAuthor: false, now: NOW });
    assert.match(sending, /Sending…/);
    assert.match(sending, /opacity-70/);

    const quick = render(ui.QuickReplies, { onPick: () => undefined });
    assert.match(quick, /Great job!/);
    assert.match(quick, /role="group"/);
  } finally {
    await server.close();
  }
});

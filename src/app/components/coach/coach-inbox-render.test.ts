import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const needsAttention = [
  {
    athleteId: 'a-dana',
    displayName: 'Dana Levi',
    reasons: ['missed_workouts', 'pain_reported'],
    handledReasons: ['no_recent_run'],
    missedCount: 2,
    attentionItems: [
      { reason: 'pain_reported', occurredAt: '2026-10-14T06:30:00Z', detail: 'Left knee sore after the tempo', handled: false },
      { reason: 'missed_workouts', occurredAt: '2026-10-13', detail: 'Tempo 6 km', handled: false },
      { reason: 'no_recent_run', occurredAt: null, detail: null, handled: true },
    ],
  },
  {
    athleteId: 'a-ben',
    displayName: 'Ben Cohen',
    reasons: ['no_upcoming_plan'],
    attentionItems: [{ reason: 'no_upcoming_plan', occurredAt: null, detail: null, handled: false }],
  },
];

const upcoming = [
  {
    date: '2026-10-16',
    items: [{ assignedWorkoutId: 'w1', athleteId: 'a-ben', athleteName: 'Ben Cohen', name: 'Intervals 6×800', scheduledDate: '2026-10-16', executionStatus: 'planned' }],
  },
];

const back = { to: '/planning', label: 'Planning' };

test('the Today inbox renders one row per reason with its action and Mark handled', async () => {
  // Vite owns react-router here, so the test's MemoryRouter and the component's Link share one context.
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/coach/CoachTodayInbox.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const render = (props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ui.CoachTodayInbox as never, props as never)));

    const html = render({ needsAttention, upcoming, canMarkHandled: true, back });
    assert.match(html, />Today</);
    assert.match(html, /3 to handle/);
    // Pain first, then the missed workouts, then nothing planned; each with its action.
    const pain = html.indexOf('Reported pain');
    const missed = html.indexOf('2 missed workouts');
    const noPlan = html.indexOf('Nothing planned next week');
    assert.ok(pain > -1 && pain < missed && missed < noPlan, 'urgency order');
    assert.match(html, /Left knee sore after the tempo/);
    assert.match(html, /Tempo 6 km/);
    assert.match(html, /Check in about the pain/);
    assert.match(html, /Check in about the missed runs/);
    assert.match(html, /href="\/planning\/athlete-view\?athleteId=a-ben"[^>]*>Schedule workouts</);
    assert.equal(html.match(/Mark handled<\/button>/g)?.length, 3);
    assert.match(html, /<time class="g-small g-muted" datetime="2026-10-14T06:30:00Z">/i);
    // The reason badge: tone class, an icon and the words.
    assert.match(html, /g-badge-missed[^"]*"><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>Reported pain<\/span>/);
    // Handled items wait behind the toggle.
    assert.match(html, /aria-expanded="false"[^>]*>[\s\S]*?Show handled \(1\)/);
    assert.doesNotMatch(html, /No run in 7 days/);
    assert.doesNotMatch(html, /All clear/);

    // Nothing open: all clear, with the next sessions.
    const clear = render({ needsAttention: [needsAttention[0]].map((item) => ({ ...item, reasons: [], attentionItems: item.attentionItems.map((entry) => ({ ...entry, handled: true })) })), upcoming, canMarkHandled: true, back });
    assert.match(clear, /All clear\. Nobody needs you right now\./);
    assert.match(clear, /Intervals 6×800/);
    assert.match(clear, /Show handled \(3\)/);
    assert.doesNotMatch(clear, /to handle/);

    // A past week is read-only.
    const past = render({ needsAttention, upcoming, canMarkHandled: false, back });
    assert.match(past, /Needs attention that week/);
    assert.doesNotMatch(past, /Mark handled<\/button>/);
    assert.match(past, /Check in about the pain/);
  } finally {
    await server.close();
  }
});

test('the week strip renders seven labelled days and nothing without days', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { WeekStrip } = await server.ssrLoadModule('/src/app/components/coach/WeekStrip.tsx');
    const { buildWeekStrip } = await server.ssrLoadModule('/src/app/utils/weekStrip.ts');
    const days = buildWeekStrip([
      { date: '2026-10-11', status: 'done' },
      { date: '2026-10-12', status: 'rest' },
      { date: '2026-10-13', status: 'missed' },
      { date: '2026-10-14', status: 'partial' },
      { date: '2026-10-15', status: 'unplanned_run' },
      { date: '2026-10-16', status: 'planned' },
      { date: '2026-10-17', status: 'planned' },
    ], '2026-10-15');
    const html = renderToStaticMarkup(createElement(WeekStrip, { days, name: 'Dana' }));
    assert.match(html, /<ol[^>]*aria-label="Dana&#x27;s week: 1 done · 1 partly done · 1 missed · 2 planned · 1 unplanned run"/);
    assert.equal(html.match(/<li /g)?.length, 7);
    assert.match(html, /title="Tue: missed"/);
    assert.match(html, /<span class="sr-only">Thu: unplanned run \(today\)<\/span>/);
    for (const status of ['done', 'rest', 'missed', 'partial', 'unplanned_run', 'planned']) {
      assert.match(html, new RegExp(`data-status="${status}"`), status);
    }
    assert.equal(renderToStaticMarkup(createElement(WeekStrip, { days: [], name: 'Dana' })), '');
  } finally {
    await server.close();
  }
});

test('the key session badge is a star and the word', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { KeySessionBadge } = await server.ssrLoadModule('/src/app/components/planning/KeySessionBadge.tsx');
    const html = renderToStaticMarkup(createElement(KeySessionBadge, {}));
    assert.match(html, /g-badge-partial/);
    assert.match(html, /title="Key session"/);
    assert.match(html, /<svg[^>]*lucide-star[^>]*aria-hidden="true"[\s\S]*?<\/svg>Key<span class="sr-only"> session<\/span>/);
  } finally {
    await server.close();
  }
});

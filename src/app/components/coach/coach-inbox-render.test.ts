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

test('the morning inbox renders one card per athlete in severity tiers, with its action and Mark handled', async () => {
  // Vite owns react-router here, so the test's MemoryRouter and the component's Link share one context.
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/coach/CoachTodayInbox.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const render = (props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ui.CoachTodayInbox as never, props as never)));
    const thursday = new Date(2026, 9, 15, 8, 0);
    const monday = new Date(2026, 9, 12, 8, 0);

    const html = render({ needsAttention, canMarkHandled: true, back, now: thursday });
    assert.match(html, />To handle</);
    // Two athletes, two cards.
    assert.match(html, /g-badge-bad[^"]*">2</);
    assert.equal(html.match(/class="g-cm-card"/g)?.length, 2);
    // Pain is urgent; nothing planned is important from Thursday.
    const urgent = html.indexOf('id="hub-tier-urgent"');
    const important = html.indexOf('id="hub-tier-important"');
    const pain = html.indexOf('Reported pain');
    const missed = html.indexOf('2 missed workouts');
    const noPlan = html.indexOf('Nothing planned next week');
    assert.ok(urgent > -1 && urgent < pain && pain < missed && missed < important && important < noPlan, 'tier and card order');
    assert.match(html, /data-severity="urgent" data-kind="attention" data-reason="pain_reported"/);
    assert.match(html, /Left knee sore after the tempo/);
    // The second reason of Dana's card is a muted badge, without its own action.
    assert.doesNotMatch(html, /Tempo 6 km/);
    assert.match(html, /Check in about the pain/);
    assert.doesNotMatch(html, /Check in about the missed runs/);
    // One short action per card; the long wording stays in the title.
    assert.match(html, /href="\/planning\/assignments\?athleteId=a-ben"[^>]*>Schedule<\/a>/);
    assert.match(html, /title="Schedule workouts"/);
    assert.match(html, /focus=pain"[^>]*>Pain report<\/a>/);
    assert.equal(html.match(/data-today-handle/g)?.length, 2);
    assert.match(html, /<time class="g-small g-muted" datetime="2026-10-14T06:30:00Z">/i);
    // The reason badge: tone class, an icon and the words.
    assert.match(html, /g-badge-bad[^"]*"><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>Reported pain<\/span>/);
    // Handled items wait behind the toggle.
    assert.match(html, /aria-expanded="false"[^>]*>[\s\S]*?Show handled \(1\)/);
    assert.doesNotMatch(html, /No run in 7 days/);
    assert.doesNotMatch(html, /All clear/);

    // Early in the week nothing planned is for information: one folded line while pain waits.
    const early = render({ needsAttention, canMarkHandled: true, back, now: monday });
    assert.match(early, /data-tier="info" aria-expanded="false">[\s\S]*?1 for your information[\s\S]*?Show<\/span><\/button>/);
    assert.doesNotMatch(early, /Nothing planned next week/);

    // Next week's drafts wait as one important card that opens the board.
    const drafts = render({ needsAttention, canMarkHandled: true, back, now: thursday, draftsNextWeek: { workoutCount: 5, athleteCount: 3 }, draftsLink: '/planning/assignments?week=2026-10-18' });
    assert.match(drafts, /data-kind="drafts"[\s\S]*?5 drafts not sent[\s\S]*?href="\/planning\/assignments\?week=2026-10-18"[^>]*>Send drafts<\/a>/);
    assert.match(drafts, /g-badge-bad[^"]*">3</);

    // Nothing open: the green check, and how many already ran.
    const cleared = [needsAttention[0]].map((item) => ({ ...item, reasons: [], attentionItems: item.attentionItems.map((entry) => ({ ...entry, handled: true })) }));
    const clear = render({ needsAttention: cleared, canMarkHandled: true, back, now: thursday, ranToday: { done: 13, total: 18 } });
    assert.match(clear, /g-cm-clear-mark/);
    assert.match(clear, /Everything is handled/);
    assert.match(clear, /13\/18 ran today/);
    assert.match(clear, /Show handled \(3\)/);
    assert.match(render({ needsAttention: cleared, canMarkHandled: true, back, now: thursday }), /All clear\. Nobody needs you right now\./);

    // Metric and race proposals join the athlete's card with Approve and Reject.
    const proposal = (id: string, reason: string) => ({
      proposalId: id, athleteId: 'a-ben', athleteName: 'Ben Cohen', metric: 'maxHr', unit: 'bpm', proposedValue: 190, currentValue: 188,
      source: 'garmin', reason, status: 'pending', createdAt: '2026-10-18T08:00:00Z', decidedAt: null, appliedValue: null, rejectReason: null,
    });
    const withProposals = render({ needsAttention, proposals: [proposal('p1', 'garmin_vo2max'), proposal('p2', 'race_result')], canMarkHandled: true, back, now: monday });
    assert.match(withProposals, /Metric to approve/);
    assert.match(withProposals, /Race to approve/);
    assert.equal(withProposals.match(/<div class="[^"]*" data-kind="proposal"/g)?.length, 2);
    assert.equal(withProposals.match(/class="g-cm-card"/g)?.length, 2);
    assert.match(withProposals, /g-badge-bad[^"]*">2</);
    // A past week never offers approvals.
    assert.doesNotMatch(render({ needsAttention, proposals: [proposal('p1', 'garmin_vo2max')], canMarkHandled: false, back, now: thursday }), /Metric to approve/);

    // A past week is read-only.
    const past = render({ needsAttention, canMarkHandled: false, back, now: thursday });
    assert.match(past, /Needs attention that week/);
    assert.doesNotMatch(past, /data-today-handle/);
    assert.match(past, /Check in about the pain/);
  } finally {
    await server.close();
  }
});

test('the pulse row shows 3 tiles on a phone, the empty week in words, and the fast tile framed', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const { PulseRow, RepSquares } = await server.ssrLoadModule('/src/app/components/coach/morning/PulseRow.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const render = (pulse: unknown) =>
      renderToStaticMarkup(createElement(MemoryRouter, null, createElement(PulseRow as never, { pulse, back } as never)));
    const athlete = {
      athleteId: 'a-dana', displayName: 'Dana Levi', email: 'dana@x.com', repsHit: 2, repsTotal: 6, repsFast: 3, mainPartCompliance: 2 / 6,
      keyDone: 1, keyDue: 2, keyMissed: 1, onTrack: false,
      workouts: [{ assignedWorkoutId: 'w1', name: 'Intervals', code: 'INT', scheduledDate: '2026-10-13', executionStatus: 'completed', repsHit: 2, repsTotal: 6, repsFast: 3 }],
    };
    const html = render({
      repsHit: 30, repsTotal: 40, repsFast: 6, mainPartCompliance: 0.75, mainPartComplianceBaseline: 0.7, fastRate: 0.15, fastAthleteCount: 1,
      keyDone: 7, keyDue: 9, keyPlanned: 12, trackedCount: 9, onTrackCount: 7, target: 0.8, athletes: [athlete],
    });
    assert.equal(html.match(/data-pulse=/g)?.length, 3);
    assert.match(html, /Main-part pace[\s\S]*?75%/);
    assert.match(html, /data-trend="up">▲ 5 vs 4 weeks/);
    assert.match(html, /Key sessions[\s\S]*?7<small>\/9<\/small>/);
    assert.match(html, /data-pulse="fast"><button[^>]*data-alert="true"/);
    assert.doesNotMatch(html, /On track/);

    const empty = render({ repsHit: 0, repsTotal: 0, repsFast: 0, mainPartCompliance: null, fastAthleteCount: 0, keyDone: 0, keyDue: 0, keyPlanned: 0, trackedCount: 0, onTrackCount: 0, target: 0.8, athletes: [] });
    assert.equal(empty.match(/No quality sessions yet/g)?.length, 2);
    assert.doesNotMatch(empty, /0%/);
    assert.doesNotMatch(empty, /<button/);

    const squares = renderToStaticMarkup(createElement(RepSquares as never, { squares: ['hit', 'fast', 'slow'] } as never));
    assert.match(squares, /role="img" aria-label="Rep in range, Rep too fast, Rep too slow"/);
    assert.equal(squares.match(/class="g-cm-rep"/g)?.length, 3);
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

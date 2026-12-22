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

    const html = render({ needsAttention, canMarkHandled: true, back, now: thursday, photos: new Map([['a-dana', 'https://signed.example.com/dana.png']]) });
    assert.match(html, />Needs you now</);
    assert.doesNotMatch(html, /g-cm-swipe-hint/);
    // Two athletes, two athlete cards (owner 2026-12-20: the roster line's look); the severity is the card's stripe.
    assert.match(html, /id="hub-attention"[^>]*>Needs you now<\/h2><span class="g-small g-muted g-num" dir="ltr">2</);
    assert.doesNotMatch(html, /g-cm-sev/);
    assert.equal(html.match(/class="g-cm-card g-cm-athlete[^"]*"/g)?.length, 2);
    // The photo comes from the day report; an athlete without one keeps the initials.
    assert.match(html, /<img[^>]*src="https:\/\/signed\.example\.com\/dana\.png"/);
    assert.equal((html.match(/<img /g) ?? []).length, 1);
    // The tier headings stay for screen readers; the legend under the list names the stripe colours.
    assert.match(html, /<h3 class="g-cm-tier g-label sr-only" id="hub-tier-urgent" data-tier="urgent">/);
    assert.match(html, /data-testid="today-severity-legend"[\s\S]*?Urgent[\s\S]*?Important[\s\S]*?For your information/);
    // Pain is urgent; nothing planned is important from Thursday.
    const urgent = html.indexOf('id="hub-tier-urgent"');
    const important = html.indexOf('id="hub-tier-important"');
    const pain = html.indexOf('Reported pain');
    const missed = html.indexOf('2 missed workouts');
    const noPlan = html.indexOf('Nothing planned next week');
    assert.ok(urgent > -1 && urgent < pain && pain < missed && missed < important && important < noPlan, 'tier and card order');
    assert.match(html, /data-severity="urgent" data-kind="attention" data-reason="pain_reported"/);
    assert.match(html, /Left knee sore after the tempo/);
    // The second reason of Dana's card keeps its detail and its own action.
    assert.match(html, /data-today-more="missed_workouts"/);
    assert.match(html, /Tempo 6 km/);
    assert.match(html, /Check in about the pain/);
    assert.match(html, /Check in about the missed runs/);
    // One short action per card; the long wording stays in the title.
    assert.match(html, /href="\/planning\/assignments\?athleteId=a-ben"[^>]*>Schedule<\/a>/);
    assert.match(html, /title="Schedule workouts"/);
    assert.match(html, /focus=pain"[^>]*>Pain report<\/a>/);
    // Owner 2026-12-20: Dana has two reasons, so each is its own row with its own ✓ (and swipe); Ben has one.
    assert.equal(html.match(/data-today-handle/g)?.length, 3);
    assert.match(html, /data-reason="pain_reported"[^>]*class="g-cm-card g-cm-athlete g-cm-multi"/);
    assert.equal(html.match(/class="g-cm-reason-row"/g)?.length, 2);
    assert.match(html, /aria-label="Mark handled: Dana Levi, Reported pain"/);
    assert.match(html, /aria-label="Mark handled: Dana Levi, 2 missed workouts"/);
    assert.doesNotMatch(html, /Handled · 2/);
    assert.match(html, /<time class="g-small g-muted whitespace-nowrap" datetime="2026-10-14T06:30:00Z">/i);
    // The reason badge: tone class, an icon and the words.
    assert.match(html, /g-badge-bad[^"]*"><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>Reported pain<\/span>/);
    // Handled items wait behind the toggle.
    assert.match(html, /aria-expanded="false"[^>]*>[\s\S]*?Show handled \(1\)/);
    assert.doesNotMatch(html, /No run in 7 days/);
    assert.doesNotMatch(html, /All clear/);

    // Early in the week nothing planned is for information: the same athlete card, in the info colour.
    const early = render({ needsAttention, canMarkHandled: true, back, now: monday });
    assert.match(early, /<h3 class="g-cm-tier g-label sr-only" id="hub-tier-info" data-tier="info">/);
    assert.match(early, /data-severity="info"[^>]*class="g-cm-card g-cm-athlete"/);
    assert.doesNotMatch(early, /g-cm-plain/);
    assert.doesNotMatch(early, /for your information/);

    // Next week's drafts wait as one important card that opens the board.
    const drafts = render({ needsAttention, canMarkHandled: true, back, now: thursday, draftsNextWeek: { workoutCount: 5, athleteCount: 3 }, draftsLink: '/planning/assignments?week=2026-10-18' });
    assert.match(drafts, /data-kind="drafts"[\s\S]*?5 drafts not sent[\s\S]*?href="\/planning\/assignments\?week=2026-10-18"[^>]*>Send drafts<\/a>/);
    assert.match(drafts, /id="hub-attention"[^>]*>Needs you now<\/h2><span class="g-small g-muted g-num" dir="ltr">3</);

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
    assert.equal(withProposals.match(/class="g-cm-card g-cm-athlete[^"]*"/g)?.length, 2);
    assert.match(withProposals, /id="hub-attention"[^>]*>Needs you now<\/h2><span class="g-small g-muted g-num" dir="ltr">2</);
    // A past week never offers approvals.
    assert.doesNotMatch(render({ needsAttention, proposals: [proposal('p1', 'garmin_vo2max')], canMarkHandled: false, back, now: thursday }), /Metric to approve/);

    // The shortcuts (week proposal, review, changes to approve) sit above the card, not inside it.
    const withLead = render({ needsAttention, canMarkHandled: true, back, now: thursday, lead: createElement('a', { href: '/x' }, 'Week proposal') });
    assert.ok(withLead.indexOf('data-testid="today-shortcuts"') > -1 && withLead.indexOf('data-testid="today-shortcuts"') < withLead.indexOf('id="hub-attention"'));
    assert.doesNotMatch(withLead, /g-cm-lead flex/);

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
    assert.match(html, /<ol[^>]*aria-label="Dana&#x27;s week: 2 done · 1 missed · 2 planned · 1 unplanned run"/);
    assert.equal(html.match(/<li /g)?.length, 7);
    assert.match(html, /title="Tue: missed"/);
    assert.match(html, /<span class="sr-only">Thu: unplanned run \(today\)<\/span>/);
    for (const status of ['done', 'rest', 'missed', 'unplanned_run', 'planned']) {
      assert.match(html, new RegExp(`data-status="${status}"`), status);
    }
    assert.equal(renderToStaticMarkup(createElement(WeekStrip, { days: [], name: 'Dana' })), '');
  } finally {
    await server.close();
  }
});

test('the key session badge is a star and what the session is: quality, or a long run', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { KeySessionBadge } = await server.ssrLoadModule('/src/app/components/planning/KeySessionBadge.tsx');
    const html = renderToStaticMarkup(createElement(KeySessionBadge, { workout: { workoutType: 'threshold', code: 'THRS·3×10m@T' } }));
    assert.match(html, /g-badge-partial/);
    assert.match(html, /<svg[^>]*lucide-star[^>]*aria-hidden="true"[\s\S]*?<\/svg>Quality session</);
    const long = renderToStaticMarkup(createElement(KeySessionBadge, { workout: { workoutType: 'long', code: 'LONG·16K' } }));
    assert.match(long, /<\/svg>Long run</);
    const byCode = renderToStaticMarkup(createElement(KeySessionBadge, { workout: { workoutType: 'other', name: 'LONG·16K' } }));
    assert.match(byCode, /<\/svg>Long run</);
    assert.doesNotMatch(html + long, />Key</);
  } finally {
    await server.close();
  }
});

test('today grid, the 7-day strip and the quick actions render their parts', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const inRouter = (element: unknown) => renderToStaticMarkup(createElement(MemoryRouter, null, element as never));
    const { TodayGridBody } = await server.ssrLoadModule('/src/app/components/coach/morning/TodayAttendanceGrid.tsx');
    const { CoachQuickActions } = await server.ssrLoadModule('/src/app/components/coach/morning/CoachQuickActions.tsx');

    const athlete = (athleteId: string, displayName: string, status: string, extra: Record<string, unknown> = {}) => ({
      athleteId, displayName, email: `${athleteId}@x.com`, groupId: null, groupName: null, groupIds: [], status, hasKeySession: false,
      plannedKm: 10, plannedDurationSeconds: 3600, actualKm: 0, actualDurationSeconds: 0, distanceDeviationPercent: null, durationDeviationPercent: null,
      complianceScore: null, painReported: false, maxRpe: null, flags: [], workouts: [], unplannedRuns: [], ...extra,
    });
    const report = {
      clubId: 'c', date: '2026-10-25', today: '2026-10-25', isToday: true, isFuture: false, generatedAt: '2026-10-25T07:00:00Z', groups: [],
      summary: { athleteCount: 3, athletesPlanned: 2, completed: 1, partial: 0, missed: 1, pending: 0, rest: 1, restWithRun: 1, workoutsPlanned: 2, workoutsDone: 1,
        unplannedRunCount: 1, flaggedCount: 0, completionRate: 0.5, plannedKm: 20, actualKm: 16.4, unplannedKm: 6, distanceDeviationPercent: null, avgComplianceScore: 0.84 },
      athletes: [
        athlete('a-dana', 'Dana Levi', 'completed', { complianceScore: 0.84, actualKm: 10, profileImageUrl: 'https://signed.example.com/dana.png', workouts: [{ assignedWorkoutId: 'w1', activityId: 'act-1', name: 'Tempo' }] }),
        athlete('a-ben', 'Ben Cohen', 'missed', { workouts: [{ assignedWorkoutId: 'w2', activityId: null, name: 'Easy' }] }),
        athlete('a-fay', 'Fay Gal', 'rest', { plannedKm: 0, unplannedRuns: [{ activityId: 'act-9', name: 'Run', distanceKm: 6.4, durationSeconds: 2000 }] }),
      ],
    };
    const grid = inRouter(createElement(TodayGridBody as never, { data: report, back, allLink: '/planning?tab=day' } as never));
    assert.match(grid, /Today[\s\S]*?1\/2[\s\S]*?1 unplanned/);
    // Reported 2026-12-09: athletes with a photo showed initials. The photo from the day report is the avatar.
    assert.match(grid, /<img[^>]*src="https:\/\/signed\.example\.com\/dana\.png"/);
    assert.equal((grid.match(/<img /g) ?? []).length, 1, 'only the athlete with a photo renders an image');
    assert.match(grid, /href="\/planning\?tab=day"[^>]*>All of today&#x27;s workouts</);
    assert.doesNotMatch(grid, /Km today|Avg compliance|g-cm-today-stats/);
    // Missed first; done opens the run, missed opens the planned workout, unplanned opens its run.
    const order = ['a-ben', 'a-dana', 'a-fay'].map((id) => grid.indexOf(`href="/${id === 'a-ben' ? 'workouts/scheduled/w2' : id === 'a-dana' ? 'workout/act-1' : 'workout/act-9'}`));
    assert.ok(order.every((index) => index > -1) && order[0] < order[1] && order[1] < order[2], 'avatar order and targets');
    assert.match(grid, /data-attendance="missed"[\s\S]*?data-state="missed"/);
    assert.match(grid, /data-state="unplanned"[\s\S]*?6\.4 km/);
    assert.match(grid, /aria-label="Ben Cohen · Missed · ~10 km"/);
    // km only (owner 2026-12-09): a done athlete shows the km run, never the compliance percent.
    assert.match(grid, /aria-label="Dana Levi · Completed · 10 km"/);
    assert.doesNotMatch(grid, /g-cm-att-sub[^>]*>\d+%/);

    // Owner 2026-12-07: three unplanned runs today, the avatar opened only the first. Two runs or more → the athlete page.
    const many = { ...report, athletes: [athlete('a-ofir', 'Ofir Ben', 'rest', { plannedKm: 0, unplannedRuns: [
      { activityId: 'r1', name: 'Run', distanceKm: 4, durationSeconds: 1400 },
      { activityId: 'r2', name: 'Run', distanceKm: 24, durationSeconds: 7600 },
      { activityId: 'r3', name: 'Run', distanceKm: 2, durationSeconds: 680 },
    ] })] };
    const manyGrid = inRouter(createElement(TodayGridBody as never, { data: many, back, allLink: '/planning?tab=day' } as never));
    assert.match(manyGrid, /href="\/planning\/athlete-view\?athleteId=a-ofir"/);
    assert.doesNotMatch(manyGrid, /href="\/workout\/r1"/);

    const actions = inRouter(createElement(CoachQuickActions as never, { unread: 3 } as never));
    assert.match(actions, /New workout[\s\S]*?href="\/planning\/assign"[^>]*>[\s\S]*?Schedule a workout[\s\S]*?aria-label="Conversations, 3 unread" href="\/planning\/conversations"/);
    assert.match(actions, /g-cm-badge[^>]*>3</);
    const topbar = inRouter(createElement(CoachQuickActions as never, { unread: 0, withNew: false } as never));
    assert.doesNotMatch(topbar, /New workout|g-cm-badge/);

    // Phone header (re-spec 2026-11-03): a chat icon with its badge and one "+" that opens the create sheet.
    const { CoachTodayActions } = await server.ssrLoadModule('/src/app/components/coach/morning/CoachQuickActions.tsx');
    const head = inRouter(createElement(CoachTodayActions as never, { unread: 2, className: 'lg:hidden' } as never));
    assert.match(head, /class="flex shrink-0 items-center gap-2 lg:hidden"/);
    assert.match(head, /aria-label="Conversations, 2 unread" data-testid="today-conversations"[^>]*href="\/planning\/conversations"|href="\/planning\/conversations"[^>]*data-testid="today-conversations"/);
    assert.match(head, /g-cm-head-badge[^>]*>2</);
    assert.match(head, /aria-haspopup="dialog" aria-label="Create" data-testid="today-create"/);
    // The sheet stays closed until "+" is tapped; the old row of three buttons is gone.
    assert.doesNotMatch(head, /today-create-sheet|Schedule a workout|g-cm-actions/);

    // Today card: one big "1/2 ran as planned" and a bar of done / missed / still to come.
    assert.match(grid, /<span class="g-cm-big g-num" dir="ltr">1\/2<\/span><span class="g-small g-sub">ran as planned/);
    assert.match(grid, /class="g-cm-stack"[^>]*role="img"/);
  } finally {
    await server.close();
  }
});

test('each race waiting for approval has its own row and approval; a single race stays one line', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/coach/CoachTodayInbox.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const render = (props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ui.CoachTodayInbox as never, props as never)));
    const race = (id: string, date: string) => ({ eventId: id, title: `Race ${id}`, date, distanceKm: 21.1, goalTime: '1:45:00' });
    const withRaces = (races: ReturnType<typeof race>[]) => [{
      athleteId: 'a-noa',
      displayName: 'Noa Bar',
      reasons: ['race_to_approve'],
      attentionItems: [{ reason: 'race_to_approve', occurredAt: null, detail: 'old line', handled: false, races }],
    }];
    const now = new Date(2026, 10, 5, 8, 0);

    const four = render({ needsAttention: withRaces([race('r1', '2026-12-04'), race('r2', '2027-01-08'), race('r3', '2027-02-12'), race('r4', '2027-03-19')]), canMarkHandled: true, back, now });
    assert.equal(four.match(/data-race-row=/g)?.length, 3);
    assert.match(four, /4 races to approve/);
    assert.match(four, /1 more race/);
    assert.ok(four.indexOf('Race r1') < four.indexOf('Race r2'));

    const one = render({ needsAttention: withRaces([race('r1', '2026-12-04')]), canMarkHandled: true, back, now });
    assert.doesNotMatch(one, /data-race-rows/);
    assert.match(one, /Race r1/);

    // Behind a more urgent reason the races keep their rows, and no link opens only the soonest one.
    const [noa] = withRaces([race('r1', '2026-12-04'), race('r2', '2027-01-08')]);
    const behindPain = render({
      needsAttention: [{
        ...noa,
        reasons: ['pain_reported', 'race_to_approve'],
        attentionItems: [{ reason: 'pain_reported', occurredAt: null, detail: 'Sore knee', handled: false, races: [] }, ...noa.attentionItems],
      }],
      canMarkHandled: true,
      back,
      now,
    });
    assert.match(behindPain, /data-today-more="race_to_approve"/);
    assert.equal(behindPain.match(/data-race-row=/g)?.length, 2);
    assert.doesNotMatch(behindPain, /<a [^>]*>To approve<\/a>/);
  } finally {
    await server.close();
  }
});

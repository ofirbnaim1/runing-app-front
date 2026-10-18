import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const TODAY = '2026-10-15';

function plan(id: string, executionStatus: string, extra: Record<string, unknown> = {}) {
  const done = executionStatus === 'completed';
  return {
    id,
    type: 'planned',
    status: done ? 'completed' : 'scheduled',
    title: `Plan ${id}`,
    scheduledDate: TODAY,
    activityId: done ? `run-${id}` : null,
    assignedWorkoutId: id,
    executionStatus,
    distanceMeters: 8000,
    durationSeconds: 2400,
    ...extra,
  };
}

function dashRun(activityId: string, startTime: string, km: number, seconds: number, extra: Record<string, unknown> = {}) {
  return { activityId, name: `Run ${activityId}`, startTime, distanceKm: km, durationSeconds: seconds, avgHr: 150, isLinked: false, executionStatus: 'unplanned', ...extra };
}

test('the Today hero card renders totals, plan chips, every run and the empty/loading/error states', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { TodayCard } = await server.ssrLoadModule('/src/app/components/home/TodayCard.tsx');
    const { buildTodayOverview } = await server.ssrLoadModule('/src/app/utils/homeToday.ts');
    const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    const noop = () => undefined;
    const base = { stepSegments: [], delivery: null, onOpenWorkout: noop, onOpenResult: noop, canOpenWorkout: true, date: new Date(2026, 9, 15, 12) };
    const render = (overview: unknown, extra: Record<string, unknown> = {}) =>
      renderToStaticMarkup(createElement(TodayCard as never, { ...base, overview, ...extra } as never));

    const todayBlock = {
      date: TODAY,
      runs: [
        dashRun('run-morning', '06:30', 5, 1500, { isLinked: true, executionStatus: 'completed', complianceScore: 0.92 }),
        dashRun('pm', '18:10', 10, 3300),
      ],
    };

    // Before the evening run: the open workout leads (name, numbers, structure, small details button);
    // the morning run stays listed underneath.
    const busy = buildTodayOverview({
      workouts: [plan('morning', 'completed'), plan('evening', 'planned'), plan('late', 'missed')],
      runs: [],
      todayKey: TODAY,
      today: todayBlock,
    });
    const html = render(busy);
    assert.match(html, /data-today-state="planned"/);
    assert.equal((html.match(/data-testid="today-run"/g) ?? []).length, 2, 'every run of the day is listed');
    assert.match(html, />06:30</);
    assert.match(html, />18:10</);
    assert.match(html, /data-activity-id="pm"/);
    assert.match(html, /data-plan-state="open"/);
    assert.match(html, /data-plan-state="missed"/);
    assert.doesNotMatch(html, /data-plan-state="done"/, 'a done plan is the run, not a second card');
    assert.match(html, /Workout details/);
    assert.doesNotMatch(html, /g-btn[^"]*"[^>]*>Workout details/, 'the details action is the shared corner link, not a pill button');
    assert.ok(html.indexOf('g-link') < html.indexOf('data-plan-state'), 'the link sits in the card header, above the plan');
    assert.match(html, /Plan morning/, 'the linked run shows its plan title');
    assert.match(html, /width:100%/, 'the longest run fills its bar');
    assert.match(html, /width:50%/, 'the shorter run is relative to it');
    assert.match(html, /dir="ltr"/, 'numbers are isolated');
    assert.match(html, /<h2 id="today-heading"/);
    assert.match(html, /data-testid="today-plan-numbers"/);
    assert.match(html, /About 40:00/, 'estimated time');

    // After the runs: the result, the day totals and every run; one status chip.
    const done = render(buildTodayOverview({ workouts: [plan('morning', 'completed')], runs: [], todayKey: TODAY, today: todayBlock }));
    assert.match(done, /data-today-state="done"/);
    assert.match(done, /data-testid="today-totals"/);
    assert.match(done, />15\.00</, 'total distance');
    assert.match(done, />1:20:00</, 'total time');
    assert.match(done, />5:20</, 'weighted pace');
    assert.match(done, /2 runs done today/);
    assert.equal((done.match(/data-glass="status-chip"/g) ?? []).length, 1, 'one status tag only');

    // One unscheduled run: "Unplanned" once (name and tag are the same word), "How was it?" when asked.
    const unplanned = buildTodayOverview({ workouts: [], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [dashRun('solo', '07:00', 6, 1800)] } });
    const unplannedHtml = render(unplanned, { feedbackActivityId: 'solo', onRate: noop });
    assert.match(unplannedHtml, /data-today-state="done"/);
    assert.match(unplannedHtml, /data-status="unplanned"/);
    assert.match(unplannedHtml, /How was it\?/);
    // The shared corner link (same markup as Progress on the week card), in the header right after the tag; no pill button.
    const headerRow = unplannedHtml.slice(unplannedHtml.indexOf('data-card-header'), unplannedHtml.indexOf('</h2>') + 400);
    assert.ok(headerRow.indexOf('data-status="unplanned"') > -1 && headerRow.indexOf('data-status="unplanned"') < headerRow.indexOf('g-link'), 'tag then link');
    assert.match(unplannedHtml, /<button[^>]*class="g-link [^"]*"[^>]*>Workout details/);
    assert.doesNotMatch(unplannedHtml, /g-btn[^"]*"[^>]*>Workout details/, 'no pill button');
    assert.doesNotMatch(render(unplanned), /How was it\?/, 'no prompt unless the run is the one to rate');

    // Planned only: the workout, no totals, no run list.
    const planned = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }));
    assert.match(planned, /data-today-state="planned"/);
    assert.doesNotMatch(planned, /today-totals|today-runs/);

    // Rest day: a calm empty state, with what comes next.
    const rest = render(buildTodayOverview({
      workouts: [plan('fri', 'planned', { scheduledDate: '2026-10-16', title: 'Tempo' })],
      runs: [],
      todayKey: TODAY,
    }));
    assert.match(rest, /data-today-state="rest"/);
    assert.match(rest, /data-testid="today-empty"/);
    assert.match(rest, /Rest day/);
    assert.doesNotMatch(rest, /Workout details/, 'a rest day has no workout button');
    assert.match(rest, /Next: Tomorrow, Tempo/);

    // Loading skeleton and error with a retry.
    assert.match(render(busy, { loadState: 'loading' }), /data-testid="today-card-skeleton"[^>]*|aria-busy="true"/);
    const error = render(busy, { loadState: 'error', onRetry: noop });
    assert.match(error, /data-today-state="error"/);
    assert.match(error, /Try again/);

    // Hebrew: chips and the status line are translated.
    i18n.setLang('he');
    try {
      const he = render(busy);
      assert.match(he, /לא בוצע/);
      assert.match(he, /פרטי האימון/);
      assert.match(he, /כ-40:00/);
      const heDone = render(buildTodayOverview({ workouts: [plan('morning', 'completed')], runs: [], todayKey: TODAY, today: todayBlock }));
      assert.match(heDone, /בוצע/);
      assert.match(heDone, /שתי ריצות בוצעו היום/);
      const heUnplanned = render(unplanned, { feedbackActivityId: 'solo', onRate: noop });
      assert.match(heUnplanned, /לא מתוכנן/);
      assert.match(heUnplanned, /איך היה\?/);
    } finally {
      i18n.setLang('en');
    }
  } finally {
    await server.close();
  }
});

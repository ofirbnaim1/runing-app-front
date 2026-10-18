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

    // Two runs + a planned evening workout + a done one.
    const busy = buildTodayOverview({
      workouts: [plan('morning', 'completed'), plan('evening', 'planned'), plan('late', 'missed')],
      runs: [],
      todayKey: TODAY,
      today: {
        date: TODAY,
        runs: [
          dashRun('run-morning', '06:30', 5, 1500, { isLinked: true, executionStatus: 'completed', complianceScore: 0.92 }),
          dashRun('pm', '18:10', 10, 3300),
        ],
      },
    });
    const html = render(busy);
    assert.match(html, /data-today-state="done"/);
    assert.equal((html.match(/data-testid="today-run"/g) ?? []).length, 2, 'every run of the day is listed');
    assert.match(html, /data-testid="today-totals"/);
    assert.match(html, />15\.00</, 'total distance');
    assert.match(html, />1:20:00</, 'total time');
    assert.match(html, />5:20</, 'weighted pace');
    assert.match(html, /2 runs done today/);
    assert.match(html, />06:30</);
    assert.match(html, />18:10</);
    assert.match(html, /data-activity-id="pm"/);
    assert.match(html, /data-plan-state="open"/);
    assert.match(html, /data-plan-state="missed"/);
    assert.match(html, /data-plan-state="done"/);
    assert.match(html, /Workout details/);
    assert.match(html, /Plan morning/, 'the linked run shows its plan title');
    assert.match(html, /width:100%/, 'the longest run fills its bar');
    assert.match(html, /width:50%/, 'the shorter run is relative to it');
    assert.match(html, /dir="ltr"/, 'numbers are isolated');
    assert.match(html, /<h2 id="today-heading"/);

    // Planned only: no totals, no run list.
    const planned = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }));
    assert.match(planned, /data-today-state="planned"/);
    assert.match(planned, /Your workout is waiting/);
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
      assert.match(he, /מתוכנן/);
      assert.match(he, /לא בוצע/);
      assert.match(he, /בוצע/);
      assert.match(he, /שתי ריצות בוצעו היום/);
    } finally {
      i18n.setLang('en');
    }
  } finally {
    await server.close();
  }
});

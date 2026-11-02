import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { buildAssignWorkoutPath, readAssignDate } from '../../planning/assign-athlete-link.ts';
import { groupWeekRowsByDay } from '../../../utils/coachGlass.ts';

const read = (path: string) => readFileSync(path, 'utf8');

// Vite owns react-router here, so the test's MemoryRouter and the component's Link share one context.
async function withServer<T>(run: (server: Awaited<ReturnType<typeof createServer>>) => Promise<T>) {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    return await run(server);
  } finally {
    await server.close();
  }
}

test('the tabs render four tab buttons, mark the selected one and count unread conversations', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteViewTabs.tsx');
    const html = renderToStaticMarkup(createElement(ui.AthleteViewTabs as never, { value: 'conversations', onChange: () => undefined, unreadCount: 2 } as never));
    assert.equal(html.match(/role="tab"/g)?.length, 4);
    assert.match(html, /role="tablist"/);
    assert.match(html, /id="athlete-tab-conversations"[^>]*aria-selected="true"/);
    assert.match(html, /aria-selected="false"[^>]*tabindex="-1"/);
    assert.match(html, />2<\/span>/);
    const quiet = renderToStaticMarkup(createElement(ui.AthleteViewTabs as never, { value: 'board', onChange: () => undefined } as never));
    assert.doesNotMatch(quiet, /unread/);
  });
});

test('the conversations tab lists workouts with the unread ones first and a clear empty state', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteConversationsTab.tsx');
    const rows = [
      { key: 'assignment:a1', kind: 'assignment', id: 'a1', title: 'Tempo 6 km', date: '2026-10-16' },
      { key: 'activity:r2', kind: 'activity', id: 'r2', title: 'Long run', date: '2026-10-12' },
    ];
    const html = renderToStaticMarkup(createElement(ui.AthleteConversationsTab as never, {
      athleteEmail: 'maya@example.com',
      rows,
      unread: [{ kind: 'activity', id: 'r2', threadKey: 'activity:r2', unreadCount: 1 }],
      onOpenWorkout: () => undefined,
      onUnreadChange: () => undefined,
    } as never));
    assert.ok(html.indexOf('Long run') < html.indexOf('Tempo 6 km'), 'unread first');
    assert.match(html, /data-unread="true"/);
    assert.match(html, /aria-expanded="false"/);
    const empty = renderToStaticMarkup(createElement(ui.AthleteConversationsTab as never, { athleteEmail: 'x@y.z', rows: [], unread: [], onOpenWorkout: () => undefined, onUnreadChange: () => undefined } as never));
    assert.match(empty, /No workouts to talk about yet\./);
  });
});

test('the week renders day by day and an empty day offers "+" into the assign flow on that day', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/CoachAthleteInsights.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const weekly = {
      status: 'ready',
      data: {
        weekStart: '2026-10-18',
        days: [
          { date: '2026-10-18', planned: [{ assignedWorkoutId: 'w1', name: 'Easy 8 km', scheduledDate: '2026-10-18', executionStatus: 'completed', plannedDistanceKm: 8 }], activities: [] },
        ],
      },
    };
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ui.WeekWorkoutsCard as never, {
      weekly,
      todayIso: '2026-10-20',
      navigator: null,
      onOpen: () => undefined,
      onChanged: () => undefined,
      dayList: { weekStart: '2026-10-18', addHref: (date: string) => buildAssignWorkoutPath('a1', date) },
    } as never)));
    assert.equal(html.match(/<li class="g-tile/g)?.length, 7);
    assert.match(html, /Easy 8 km/);
    assert.match(html, /href="\/planning\/assign\?athleteId=a1&amp;date=2026-10-19"/);
    assert.match(html, /data-today="true"/);
    // The open-workout button uses the one app-wide caption.
    assert.match(html, /Workout details/);
  });
});

test('the side column shows the conversation, the next goal and the week in numbers', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteSideColumn.tsx');
    const html = renderToStaticMarkup(createElement(ui.AthleteSideColumn as never, {
      unreadTitle: 'Tempo 6 km', unreadCount: 1, onOpenConversations: () => undefined, goalText: 'Half marathon', weekDistanceText: '32.0 km', weekTargetText: 'of 48 km',
    } as never));
    assert.match(html, /Tempo 6 km/);
    assert.match(html, /Half marathon/);
    assert.match(html, /32\.0 km/);
    // On every screen: under the content on the phone, a side column on the computer.
    assert.doesNotMatch(html, /class="hidden/);
    assert.match(html, /lg:flex/);
  });
});

test('days of a week group their rows and keep empty days; the assign link carries a valid day only', () => {
  const days = groupWeekRowsByDay('2026-10-21', [{ date: '2026-10-20', n: 1 }, { date: '2026-10-20', n: 2 }, { date: '2026-10-24', n: 3 }]);
  assert.deepEqual(days.map((day) => day.date), ['2026-10-18', '2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24']);
  assert.equal(days[2].rows.length, 2);
  assert.equal(days[0].rows.length, 0);
  assert.equal(buildAssignWorkoutPath('a1', '2026-10-19'), '/planning/assign?athleteId=a1&date=2026-10-19');
  assert.equal(buildAssignWorkoutPath('a1', 'tomorrow'), '/planning/assign?athleteId=a1');
  assert.equal(buildAssignWorkoutPath('', '2026-10-19'), '/planning/assign');
  assert.equal(readAssignDate('?athleteId=a1&date=2026-10-19'), '2026-10-19');
  assert.equal(readAssignDate('?date=x'), '');
});

test('edit, password reset and delete live only in the header menu of the athlete view', () => {
  const menu = read('src/app/components/coach/athlete-view/AthleteActionsMenu.tsx');
  assert.match(menu, /buildEditAthletePath\(athlete\.athleteId\)/);
  assert.match(menu, /resetClubMemberPassword\(target\.userId\)/);
  assert.match(menu, /deletePlanningAthlete\(clubId, coachEmail, athlete\.athleteId\)/);
  assert.match(menu, /text-missed focus:text-missed/);
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(view, /<AthleteActionsMenu/);
  assert.doesNotMatch(view, /deletePlanningAthlete/);
  // The athletes list opens its edit form from ?edit=<athleteId>.
  assert.match(read('src/app/screens/PlanningAthletes.tsx'), /searchParams\.get\('edit'\)/);
});

test('the screen is split into the four tabs and remembers the tab in the URL', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  for (const panel of ['boardPanel', 'performancePanel', 'conversationsPanel', 'profilePanel']) assert.match(view, new RegExp(`const ${panel} =`));
  assert.match(view, /athleteViewTabSearch\(\s*tab,/);
  assert.match(view, /pt-safe/);
  // The performance and profile tabs are their own components; the screen only passes data.
  assert.match(view, /const performancePanel = selectedAthlete \? \(\s*<AthletePerformancePanel/);
  assert.match(view, /const profilePanel = selectedAthlete \? \(\s*<AthleteProfilePanel/);
  // Nothing in the athlete's own screens shows the subscription.
  assert.doesNotMatch(read('src/app/screens/Me.tsx'), /PaymentPlanCard/);
});

test('"race to approve" opens on the profile tab, where the events card opens the suggested race', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(view, /searchParams\.get\('focus'\) === 'race' \? 'profile'/);
  assert.match(view, /const profilePanel[\s\S]*openPendingRace=\{focusRace\}/);
});

test('the pain report from the coach home opens the page at the top with the pain card glowing, not mid-page', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(view, /window\.scrollTo\(\{ top: 0 \}\);/);
  assert.match(view, /card\.getBoundingClientRect\(\)\.top > window\.innerHeight \* 0\.6\) card\.scrollIntoView/);
  assert.match(view, /card\.dataset\.focused = 'true'/);
  assert.match(read('src/styles/glass.css'), /\[data-testid="athlete-pain-card"\]\[data-focused="true"\] \{ animation: g-pain-focus/);
});

test('away days and races show on their own days of the athlete week, like the board (QA R4)', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/CoachAthleteInsights.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const weekly = { status: 'ready', data: { weekStart: '2026-10-18', days: [] } };
    const events = [
      { eventId: 'e1', type: 'unavailable', title: 'חופשה', date: '2026-10-22', endDate: '2026-10-23', athleteId: 'a1' },
      { eventId: 'e2', type: 'race', title: 'מרוץ 10K', date: '2026-10-24', athleteId: 'a1', racePriority: 'A', status: 'confirmed' },
    ];
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ui.WeekWorkoutsCard as never, {
      weekly,
      todayIso: '2026-10-20',
      navigator: null,
      onOpen: () => undefined,
      onChanged: () => undefined,
      dayList: { weekStart: '2026-10-18', addHref: (date: string) => buildAssignWorkoutPath('a1', date), events },
    } as never)));
    const days = html.split('<li class="g-tile').slice(1);
    assert.equal(days.length, 7);
    assert.deepEqual(days.map((day) => (day.match(/data-event-chip="unavailable"/g) ?? []).length), [0, 0, 0, 0, 1, 1, 0]);
    assert.match(days[6], /data-event-chip="race"/);
    assert.match(days[4], /חופשה/);
  });
  const screen = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(screen, /events: selectedAthlete \? eventsForAthlete\(athleteEvents\.events/);
  assert.match(screen, /summaryWeekStart < todayIso \? summaryWeekStart : todayIso/);
});

// ---------------------------------------------------------------------------------------------
// Performance and profile tabs (approved redesign): one place for each fact.

const athlete = {
  athleteId: 'a2', firstName: 'Yuval', lastName: 'Cohen', displayName: 'Yuval Cohen', email: 'yuval@example.com', gender: 'male',
  base10kPaceSeconds: 255, personalBests: { fiveKSeconds: 1200 }, personalRecords: null, maxHr: 190, nearestGoal: null,
};
const training = {
  status: 'ready',
  data: {
    vdot: { value: 48.3, source: 'recent_race' },
    paceTable: [{ code: 'E', name: 'Easy', zone: 1, paceMinSecondsPerKm: 330, paceMaxSecondsPerKm: 360 }, { code: 'T', name: 'Threshold', zone: 4, paceSecondsPerKm: 255 }],
    zones: { method: 'maxhr', maxHrUsed: 190, zones: [{ zone: 1, name: 'Recovery', minBpm: 100, maxBpm: 120 }] },
  },
};

test('the performance tab has the target once, the merged load and fitness card, the chart legend and no heart-rate zones', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthletePerformancePanel.tsx');
    const html = renderToStaticMarkup(createElement(MemoryRouterOf(await server.ssrLoadModule('react-router')), null, createElement(ui.AthletePerformancePanel as never, {
      athleteId: 'a2',
      weekReloadKey: 0,
      todayIso: '2026-11-02',
      currentWeek: { status: 'ready', data: { weekStart: '2026-11-01', days: [], distanceKm: 24.7, targetKm: 55, doneCount: 3, dueCount: 4, avgComplianceScore: 0.92 } },
      weeklyTarget: { weekStart: '2026-11-01', weekEnd: '2026-11-07', hasTarget: true, targetKm: 55, completedKm: 24.7, remainingKm: 30.3 },
      onSaveTarget: async () => '',
      trainingLoad: { status: 'loading' },
      fitness: { status: 'loading' },
      onFitnessRetry: () => undefined,
    } as never)));
    assert.equal(html.match(/data-testid="week-target-tile"/g)?.length, 1, 'one target tile');
    assert.equal(html.match(/data-testid="week-target-edit"/g)?.length, 1, 'edit pencil on the current week');
    assert.match(html, /whitespace-nowrap g-num">55 km</);
    assert.match(html, /24\.7/);
    assert.doesNotMatch(html, /Weekly Running Target|Week target|Heart-rate zones/);
    assert.equal(html.match(/data-testid="athlete-load-fitness"/g)?.length, 1);
    assert.match(html, /role="radiogroup"[^>]*aria-label="Load and fitness"/);
    assert.equal(html.match(/data-testid="planned-vs-done"/g)?.length, 1);
  });
});

function MemoryRouterOf(router: { MemoryRouter: unknown }) {
  return router.MemoryRouter as never;
}

test('the profile tab renders four section chips and only the chosen section, remembered in ?section=', async () => {
  await withServer(async (server) => {
    const router = await server.ssrLoadModule('react-router');
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteProfilePanel.tsx');
    const props = {
      athlete, groups: [{ groupId: 'g1', name: 'Morning', notes: '', memberAthleteIds: ['a2'], memberCount: 1, status: 'active' }], events: [], today: '2026-11-02',
      trainingProfile: training, onTrainingProfileChange: () => undefined, onMetricsApplied: () => undefined, onEventSaved: () => undefined, onEventDeleted: () => undefined,
    };
    const render = (entry: string) => renderToStaticMarkup(createElement(router.MemoryRouter as never, { initialEntries: [entry] } as never, createElement(ui.AthleteProfilePanel as never, props as never)));

    const goals = render('/athletes?tab=profile');
    assert.equal(goals.match(/data-section="/g)?.length, 4);
    assert.match(goals, /data-testid="profile-section-goals"/);
    assert.doesNotMatch(goals, /athlete-paces-card|athlete-details-card|Heart-rate zones/);

    const paces = render('/athletes?tab=profile&section=paces');
    assert.match(paces, /aria-pressed="true"[^>]*data-section="paces"/);
    assert.equal(paces.match(/data-testid="athlete-paces-card"/g)?.length, 1, 'paces and bests once');
    assert.equal(paces.match(/data-testid="paces-vdot-chip"/g)?.length, 1);
    assert.doesNotMatch(paces, /VDOT paces/);
    assert.match(paces, /<bdi dir="ltr" class="g-num text-g-muted">E<\/bdi>/);

    const metrics = render('/athletes?tab=profile&section=metrics');
    assert.match(metrics, /Heart-rate zones/);
    assert.match(metrics, /Training metrics/);

    const details = render('/athletes?tab=profile&section=details');
    assert.match(details, /yuval@example\.com/);
    assert.match(details, /Morning/);
    assert.match(details, /data-testid="health-declaration-card"/);
    assert.match(details, /data-testid="payment-plan-card"/);
  });
});

test('the 13-week chart marks the target and says in how many finished weeks it was met', async () => {
  await withServer(async (server) => {
    const { buildPlannedVsDoneWeeks, summarizeTargetHits } = await server.ssrLoadModule('/src/app/utils/plannedVsDoneWeeks.ts');
    const week = (weekStart: string, doneKm: number, targetKm: number | null, isCurrentWeek = false) => ({ weekStart, isCurrentWeek, plannedKm: 40, doneKm, plannedMinutes: 0, doneMinutes: 0, plannedCount: 0, doneCount: 0, targetKm });
    const weeks = buildPlannedVsDoneWeeks([week('2026-10-11', 50, 45), week('2026-10-18', 30, 45), week('2026-10-25', 46, 45), week('2026-11-01', 5, 45, true), week('2026-10-04', 20, null)], { withTarget: true });
    assert.deepEqual(summarizeTargetHits(weeks), { hit: 2, of: 3 });
    assert.ok(weeks[0].targetHeight > 0 && weeks[4].targetHeight === 0);
  });
});

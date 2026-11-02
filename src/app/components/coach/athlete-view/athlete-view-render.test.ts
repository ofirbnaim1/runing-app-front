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
    // Seven days on the phone list and seven columns on the computer.
    assert.equal(html.match(/aria-label="Schedule a workout on/g)?.length, 13);
    assert.match(html, /Easy 8 km/);
    assert.match(html, /href="\/planning\/assign\?athleteId=a1&amp;date=2026-10-19"/);
    assert.match(html, /data-today="true"/);
    // The whole row opens the workout: no separate details button, and an empty day is a dashed rest row.
    assert.match(html, /aria-label="Open Easy 8 km"/);
    assert.doesNotMatch(html, /Workout details/);
    assert.match(html, /border-dashed/);
  });
});

test('the athlete page has no side column and the header carries no email', async () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.doesNotMatch(view, /AthleteSideColumn|athlete-side-column/);
  assert.match(view, /<AthleteHeader/);
  assert.match(view, /g-athlete-tabs-sticky/);
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteHeader.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ui.AthleteHeader as never, {
      name: 'Yuval Cohen', email: 'yuval@example.com', groupName: 'Group A', garminConnected: true, raceText: '10K Raanana',
      assignPath: '/planning/assign?athleteId=a2', back: null, menu: null, onMessage: () => undefined,
    } as never)));
    assert.doesNotMatch(html, /yuval@example\.com/);
    assert.match(html, /Group A/);
    assert.match(html, /10K Raanana/);
  });
});

test('the history is grouped by week, defaults to all and tags unplanned runs', async () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(view, /useState<WorkoutSourceFilter>\('all'\)/);
  assert.match(view, /setWorkoutSource\('all'\)/);
  assert.doesNotMatch(view, /<StatTile size="sm" variant="glass" label=\{t\('Distance'\)\}/);
  await withServer(async (server) => {
    const util = await server.ssrLoadModule('/src/app/utils/athleteHistory.ts');
    const rows = [
      { id: 'a', date: '2026-10-26', status: 'completed', origin: 'planned', distanceMeters: 10000, code: 'INT', plannedDetails: { isKeySession: true, estimatedDistanceMeters: 10000 } },
      { id: 'b', date: '2026-10-28', status: 'completed', origin: 'garmin', distanceMeters: 5000 },
      { id: 'c', date: '2026-10-21', status: 'completed', origin: 'planned', distanceMeters: 8000, plannedDetails: { estimatedDistanceMeters: 9000 } },
    ];
    const weeks = util.groupHistoryByWeek(rows);
    assert.deepEqual(weeks.map((week: { weekStart: string }) => week.weekStart), ['2026-10-25', '2026-10-18']);
    assert.equal(weeks[0].rows.length, 2);
    assert.equal(weeks[0].unplannedCount, 1);
    assert.equal(weeks[0].qualityCode, 'INT');
    assert.equal(weeks[0].doneKm, 15);
    assert.equal(weeks[0].plannedKm, 10);
    assert.equal(util.formatWeekRange('2026-10-25', '2026-10-31'), '25.10–31.10');

    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteHistoryWeeks.tsx');
    const tag = ui.historyRowTag({ origin: 'garmin', status: 'completed', date: '2026-10-28' });
    assert.equal(tag.label, 'Unplanned');
    assert.equal(ui.historyRowTag({ origin: 'planned', status: 'completed', date: '2026-10-26' }).label, 'Completed');
    assert.equal(ui.historyRowTag({ origin: 'planned', status: 'scheduled', date: '2026-10-26' }, '2026-11-02').label, 'Not done');
    assert.deepEqual(ui.HISTORY_FILTERS.map((item: { value: string }) => item.value), ['all', 'coach', 'garmin']);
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
  // Profile tab: goals, records, paces, Garmin metrics, health and the coach-only subscription.
  const profile = view.slice(view.indexOf('const profilePanel'), view.indexOf('const panels'));
  for (const card of ['AthleteGoalSummary', 'MeRunnerCard', 'GoalsTimelineCard', 'AthleteBasicsCard', 'VdotPacesCard', 'AthleteMetricsCard', 'HealthDeclarationCard', 'PaymentPlanCard']) assert.match(profile, new RegExp(`<${card}`));
  // The coach sees the athlete's own paces-and-bests card (threshold, Easy/Medium/Fast, every pace), without Edit.
  assert.doesNotMatch(profile, /<MeRunnerCard[^>]*onEdit/);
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
    // Each day shows its own chips, on the phone list and again in the computer columns.
    assert.equal((html.match(/data-event-chip="unavailable"/g) ?? []).length, 4);
    assert.equal((html.match(/data-event-chip="race"/g) ?? []).length, 2);
    assert.match(html, /חופשה/);
  });
  const screen = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(screen, /events: selectedAthlete \? eventsForAthlete\(athleteEvents\.events/);
  assert.match(screen, /summaryWeekStart < todayIso \? summaryWeekStart : todayIso/);
});

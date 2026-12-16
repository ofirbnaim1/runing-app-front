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

test('the tabs render five tab buttons, mark the selected one and count unread conversations', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteViewTabs.tsx');
    const html = renderToStaticMarkup(createElement(ui.AthleteViewTabs as never, { value: 'conversations', onChange: () => undefined, unreadCount: 2 } as never));
    assert.equal(html.match(/role="tab"/g)?.length, 5);
    assert.match(html, /role="tablist"/);
    assert.match(html, /id="athlete-tab-conversations"[^>]*aria-selected="true"/);
    assert.match(html, /aria-selected="false"[^>]*tabindex="-1"/);
    assert.match(html, />2<\/span>/);
    const quiet = renderToStaticMarkup(createElement(ui.AthleteViewTabs as never, { value: 'board', onChange: () => undefined } as never));
    assert.doesNotMatch(quiet, /unread/);
  });
});

test('the conversations tab no longer lists every workout, it loads the thread list first', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteConversationsTab.tsx');
    const rows = [
      { key: 'assignment:a1', kind: 'assignment', id: 'a1', title: 'Tempo 6 km', date: '2026-10-16' },
      { key: 'activity:r2', kind: 'activity', id: 'r2', title: 'Long run', date: '2026-10-12' },
    ];
    const html = renderToStaticMarkup(createElement(ui.AthleteConversationsTab as never, {
      athleteEmail: 'maya@example.com',
      rows,
      onUnreadChange: () => undefined,
    } as never));
    assert.doesNotMatch(html, /Tempo 6 km|Long run|aria-expanded/, 'workouts without messages are not listed');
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
      { id: 'd', date: '2026-10-29', status: 'scheduled', origin: 'planned', distanceMeters: null, code: 'TMPO', plannedDetails: { isKeySession: true } },
      { id: 'e', date: '2026-10-31', status: 'scheduled', origin: 'planned', distanceMeters: null, code: 'LONG·20K', plannedDetails: { isKeySession: true, workoutType: 'long' } },
      { id: 'c', date: '2026-10-21', status: 'completed', origin: 'planned', distanceMeters: 8000, plannedDetails: { estimatedDistanceMeters: 9000 } },
    ];
    const weeks = util.groupHistoryByWeek(rows);
    assert.deepEqual(weeks.map((week: { weekStart: string }) => week.weekStart), ['2026-10-25', '2026-10-18']);
    assert.equal(weeks[0].rows.length, 4);
    assert.equal(weeks[0].unplannedCount, 1);
    // Both quality workouts of the week, in the order they were run; the long run has its own column.
    assert.deepEqual(weeks[0].qualityCodes, ['INT', 'TMPO']);
    assert.equal(weeks[0].longCode, 'LONG·20K');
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

test('the screen is split into the five tabs and remembers the tab in the URL', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  for (const panel of ['boardPanel', 'performancePanel', 'conversationsPanel', 'profilePanel', 'intakePanel']) assert.match(view, new RegExp(`const ${panel} =`));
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
  assert.match(view, /scrollPageTo\(0\);\n?\s*if \(card\)/);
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

test('an unplanned run sits on its day of the athlete week and opens the run (owner 2026-12-04)', async () => {
  await withServer(async (server) => {
    const ui = await server.ssrLoadModule('/src/app/components/coach/CoachAthleteInsights.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const weekly = {
      status: 'ready',
      data: {
        weekStart: '2026-10-18',
        days: [
          { date: '2026-10-19', planned: [], activities: [{ activityId: 'r1', name: 'Running', localDate: '2026-10-19', distanceKm: 7.4, executionStatus: 'unplanned' }] },
          { date: '2026-10-20', planned: [], activities: [{ activityId: 'r2', name: 'Morning shakeout', localDate: '2026-10-20', distanceKm: 5, executionStatus: 'unplanned' }] },
        ],
      },
    };
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ui.WeekWorkoutsCard as never, {
      weekly,
      todayIso: '2026-10-21',
      navigator: null,
      onOpen: () => undefined,
      onOpenRun: () => undefined,
      onChanged: () => undefined,
      dayList: { weekStart: '2026-10-18', addHref: (date: string) => buildAssignWorkoutPath('a1', date) },
    } as never)));
    // Phone list + computer columns: each run is a row of its own, a button that opens it.
    assert.equal((html.match(/data-testid="athlete-week-unplanned"/g) ?? []).length, 4);
    assert.match(html, /aria-label="Open Unplanned"/, 'a generic Garmin name becomes the one "Unplanned" title');
    assert.match(html, /aria-label="Open Morning shakeout"/);
    assert.match(html, /7\.4 km/);
    // The days with a run are not rest days, and the run is not a dead chip under the week.
    assert.equal((html.match(/Rest day/g) ?? []).length, 10);
    assert.doesNotMatch(html, /Extra runs:/);
  });
  const screen = read('src/app/screens/PlanningAthleteView.tsx');
  assert.match(screen, /onOpenRun=\{openWeekRun\}/);
  assert.match(screen, /const openWeekRun[\s\S]{0,1200}origin: 'garmin'/);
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

const PERFORMANCE_PROPS = {
  athleteId: 'a2',
  weekReloadKey: 0,
  todayIso: '2026-11-02',
  currentWeek: { status: 'ready', data: { weekStart: '2026-11-01', days: [], distanceKm: 24.7, targetKm: 55, doneCount: 3, dueCount: 4, avgComplianceScore: 0.92 } },
  weeklyTarget: { weekStart: '2026-11-01', weekEnd: '2026-11-07', hasTarget: true, targetKm: 55, completedKm: 24.7, remainingKm: 30.3 },
  onSaveTarget: async () => '',
  runs: [
    { activityId: 'r1', activityDate: '2026-10-20T07:00:00', date: '2026-10-20', totalDistanceKm: 12, totalTimeSeconds: 3600, workoutName: 'Easy run' },
    { activityId: 'r2', activityDate: '2026-11-01T07:00:00', date: '2026-11-01', totalDistanceKm: 10, totalTimeSeconds: 3000, workoutName: 'Easy run' },
  ],
  plans: [
    { id: 'p1', type: 'planned', title: 'Intervals', assignedWorkoutId: 'p1', scheduledDate: '2026-10-27', distanceMeters: 10000, isKeySession: true, executionStatus: 'missed', code: 'INT · 5×1K' },
  ],
};

async function renderPerformance(server: Awaited<Parameters<Parameters<typeof withServer>[0]>[0]>, extra: Record<string, unknown> = {}) {
  const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthletePerformancePanel.tsx');
  return renderToStaticMarkup(createElement(MemoryRouterOf(await server.ssrLoadModule('react-router')), null, createElement(ui.AthletePerformancePanel as never, { ...PERFORMANCE_PROPS, ...extra } as never)));
}

test('the performance tab: one period selector, months show the verdict, hero, main-part pace, volume, load and the runs by week', async () => {
  await withServer(async (server) => {
    const oldRun = { activityId: 'r0', activityDate: '2026-05-01T07:00:00', date: '2026-05-01', totalDistanceKm: 5, totalTimeSeconds: 1800, workoutName: 'Easy run' };
    const html = await renderPerformance(server, { initialPeriod: '4', runs: [oldRun, ...PERFORMANCE_PROPS.runs] });
    assert.match(html, /data-period="4"/);
    assert.equal(html.includes('data-testid="trends-not-enough"'), false, 'history covers the 4 months');
    assert.match(html, /role="radiogroup"[^>]*aria-label="Period"/);
    for (const id of ['progress-verdict', 'trends-hero', 'progress-main-pace', 'trends-volume', 'trends-quality-tile', 'progress-runs', 'progress-filter']) {
      assert.ok(html.includes(`data-testid="${id}"`), id);
    }
    for (const id of ['athlete-load-fitness', 'trends-load-folded']) {
      assert.equal(html.includes(`data-testid="${id}"`), false, `${id}: no load / fitness card on the coach side`);
    }
    for (const id of ['trends-cumulative', 'trends-signals']) {
      assert.equal(html.includes(`data-testid="${id}"`), false, `${id} is folded into the verdict`);
    }
    assert.equal((html.match(/data-testid="progress-week"/g) ?? []).length, 17, 'every week of the 4 months, also an empty one');
    assert.ok(html.indexOf('data-week="2026-11-01"') < html.indexOf('data-week="2026-10-18"'), 'newest week first');
    assert.match(html, /data-kind="unplanned" data-testid="progress-row"/, 'a run without a plan is unplanned');
    assert.match(html, /data-testid="progress-verdict-missed"/, 'the quality not done opens from the verdict');
    assert.match(html, /data-testid="trends-hero-km"[^]*?>22</, 'the 4 months km');
    assert.match(html, /0\/1/, 'quality done of due');
    assert.match(html, /1 not done/);
    assert.equal(html.includes('data-testid="planned-vs-done"'), false, 'the old 13-week card is gone');
    assert.equal(html.includes('data-testid="athlete-week-card"'), false, 'the week card only on the week tab');
    assert.doesNotMatch(html, /Heart-rate zones/);
  });
});

test('runs by week: one table with one header, the week as a side cell over its runs, no week rows, a part switch on the phone', async () => {
  await withServer(async (server) => {
    const oldRun = { activityId: 'r0', activityDate: '2026-05-01T07:00:00', date: '2026-05-01', totalDistanceKm: 5, totalTimeSeconds: 1800, workoutName: 'Easy run' };
    const html = await renderPerformance(server, { initialPeriod: '4', runs: [oldRun, ...PERFORMANCE_PROPS.runs] });
    const desk = html.slice(html.indexOf('data-testid="progress-week-table"'), html.indexOf('</table>', html.indexOf('data-testid="progress-week-table"')));
    assert.equal((desk.match(/<thead/g) ?? []).length, 1, 'the column headers show once, not per week');
    assert.equal((desk.match(/data-testid="progress-week"/g) ?? []).length, 17, 'every week is a body of the one table');
    assert.match(desk, /<td rowSpan="1"|<td rowspan="1"/i, 'the week is a cell at the side');
    assert.match(desk, /until/, 'the week cell shows its dates');
    assert.doesNotMatch(desk, />0 runs</, 'a week without runs shows only its dates, not "0 km · 0 runs" in a tall cell');
    assert.doesNotMatch(desk, /plan \d|than the last|Faster by|Slower by/, 'no bar, no plan and no "vs previous" in the table');
    assert.match(desk, /data-kind="unplanned" data-testid="progress-row"[^]*?—/, 'a run without a main part shows a dash');
    // Phone (owner 2026-12-16, option B): no table and no "main / whole" switch; a band per week, a card per quality
    // run, the runs without a main part folded into one line (open when the week has no card).
    const phone = html.slice(html.indexOf('data-testid="progress-phone-list"'));
    assert.ok(html.includes('data-testid="progress-phone-list"'));
    assert.equal(html.includes('progress-phone-table'), false, 'no table on the phone');
    assert.equal(html.includes('progress-part-switch'), false, 'no switch: the card shows the main part and the whole run');
    assert.equal((phone.match(/data-testid="progress-week-band"/g) ?? []).length, 4, 'the phone shows 4 weeks first');
    assert.match(phone, /data-testid="progress-more-weeks"[^>]*>More weeks</);
    assert.match(phone, /data-testid="progress-folded-phone"[^]*?aria-expanded="true"[^]*?data-testid="progress-row-phone"/, 'a week with only easy runs shows them open');
    assert.match(html, /data-filter="\*"[^>]*>Clear</, 'all types on: the clear chip');
    assert.equal((html.match(/data-filter="(tempo|intervals|long|easy|unplanned)"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-filter="(tempo|intervals|long|easy|unplanned)"/g) ?? []).length, 5, 'the table opens with every type on');
    assert.equal(html.includes('data-filter="all"'), false, 'no single-choice "All" chip');
  });
});

test('the performance tab, a range longer than the saved runs: not enough data instead of numbers that repeat a shorter range', async () => {
  await withServer(async (server) => {
    const html = await renderPerformance(server, { initialPeriod: '4' });
    assert.ok(html.includes('data-testid="trends-not-enough"'));
    assert.match(html, /Not enough data for Last 4 months/);
    assert.match(html, /from 20\.10/);
    assert.match(html, /data-testid="trends-not-enough-pick"[^>]*>Show This week</, 'runs from 20.10 fill only the week');
    for (const id of ['trends-hero', 'trends-volume', 'trends-cumulative', 'trends-signals']) {
      assert.equal(html.includes(`data-testid="${id}"`), false, id);
    }
  });
});

test('the performance tab opens on 3 months, or on the longest period a shorter history fills', async () => {
  await withServer(async (server) => {
    const short = await renderPerformance(server);
    assert.match(short, /data-period="week"/, 'runs only from 20.10: not a full month yet');
    assert.equal(short.includes('data-testid="trends-not-enough"'), false);
    const oldRun = { activityId: 'r0', activityDate: '2026-05-01T07:00:00', date: '2026-05-01', totalDistanceKm: 5, totalTimeSeconds: 1800, workoutName: 'Easy run' };
    const long = await renderPerformance(server, { runs: [oldRun, ...PERFORMANCE_PROPS.runs] });
    assert.match(long, /data-period="3"/);
  });
});

test('the performance tab, week: the week card with its target once, cumulative by day, no volume card', async () => {
  await withServer(async (server) => {
    const html = await renderPerformance(server, { initialPeriod: 'week' });
    assert.match(html, /data-period="week"/);
    assert.equal(html.match(/data-testid="week-target-tile"/g)?.length, 1, 'one target tile');
    assert.equal(html.match(/data-testid="week-target-edit"/g)?.length, 1, 'edit pencil on the current week');
    assert.match(html, /whitespace-nowrap g-num">55 km</);
    assert.match(html, /24\.7/);
    assert.doesNotMatch(html, /Weekly Running Target|Week target|Heart-rate zones/);
    assert.ok(html.includes('data-testid="trends-cumulative"'));
    assert.equal(html.includes('data-testid="trends-volume"'), false);
    assert.equal(html.includes('data-testid="trends-hero"'), false);
    assert.equal(html.includes('data-testid="athlete-load-fitness"'), false);
    assert.doesNotMatch(html, /aria-label="Load and fitness"/);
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

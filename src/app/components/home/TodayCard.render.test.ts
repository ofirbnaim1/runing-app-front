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
    assert.match(html, /<button type="button" class="g-stretch"[^>]*aria-label="Workout details"/, 'the whole card opens the workout');
    assert.doesNotMatch(html, /data-card-footer/, 'no footer link row any more');
    assert.match(html, /g-milky/, 'milky glass');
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
    assert.doesNotMatch(done, /today-big-number/, 'no score for a day of several runs');

    // One linked run: the score is the big number and the step blocks are "played".
    const linkedDone = render(buildTodayOverview({
      workouts: [plan('morning', 'completed')],
      runs: [],
      todayKey: TODAY,
      today: { date: TODAY, runs: [dashRun('run-morning', '06:30', 5, 1500, { isLinked: true, executionStatus: 'completed', complianceScore: 0.92 })] },
    }), { stepSegments: [{ key: 'r', kind: 'work', intensity: 'hard', seconds: 1500, percent: 100, label: 'Run' }] });
    assert.match(linkedDone, /today-big-number"><bdi dir="ltr" class="g-num[^"]*">92%</);
    assert.match(linkedDone, /class="g-today-blocks" data-played="true"/);
    assert.equal((done.match(/data-glass="status-chip"/g) ?? []).length, 1, 'one status tag only');

    // One unscheduled run: "Unplanned" once (name and tag are the same word), "How was it?" when asked.
    const unplanned = buildTodayOverview({ workouts: [], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [dashRun('solo', '07:00', 6, 1800)] } });
    const unplannedHtml = render(unplanned, { feedbackActivityId: 'solo', onRate: noop });
    assert.match(unplannedHtml, /data-today-state="done"/);
    assert.match(unplannedHtml, /data-status="unplanned"/);
    assert.match(unplannedHtml, /How was it\?/);
    assert.match(unplannedHtml, /data-testid="today-totals-hr"><dt class="sr-only">Avg HR<\/dt><dd><bdi dir="ltr"[^>]*>150<\/bdi><svg[^>]*g-today-hr-icon/, 'the average heart rate sits in the totals');
    const noHr = render(buildTodayOverview({ workouts: [], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [dashRun('solo', '07:00', 6, 1800, { avgHr: null })] } }));
    assert.doesNotMatch(noHr, /today-totals-hr/, 'no heart rate from the watch, no heart rate in the totals');
    // The shared corner link (same markup as Progress on the week card) sits in the card footer, below the tag; no pill button.
    assert.match(unplannedHtml, /class="g-stretch"[^>]*aria-label="Workout details"/, 'the whole card opens the run');
    assert.doesNotMatch(unplannedHtml, /g-btn[^"]*"[^>]*>Workout details/, 'no pill button');
    assert.doesNotMatch(render(unplanned), /How was it\?/, 'no prompt unless the run is the one to rate');

    // Planned only: the workout, no totals, no run list.
    const planned = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }));
    const withTarget = render(buildTodayOverview({ workouts: [plan('evening', 'planned', { targetSummary: '3:19 / 3:13 / 3:06' })], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }));
    assert.doesNotMatch(withTarget, /3:19 \/ 3:13|>Target</, 'no pace target on the Today card');
    assert.match(planned, /data-today-state="planned"/);
    assert.doesNotMatch(planned, /today-totals|today-runs/);
    assert.match(planned, /data-testid="today-big-number"><bdi dir="ltr" class="g-num">8\.00</, 'the distance is the one big number');
    assert.doesNotMatch(planned, /today-step-bar/, 'no blocks until the structure loads');

    // With the structure: one block a step (width by length, taller when harder); the watch is a word in the header.
    const segments = [
      { key: 'w', kind: 'easy', intensity: 'easy', seconds: 600, percent: 30, label: 'Warm-up' },
      { key: 'r', kind: 'work', intensity: 'hard', seconds: 900, percent: 45, label: 'Run' },
      { key: 'c', kind: 'easy', intensity: 'easy', seconds: 600, percent: 25, label: 'Cool-down' },
    ];
    const waved = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }), {
      stepSegments: segments,
      delivery: { state: 'sent', tone: 'planned', title: 'On your watch', hint: '' },
    });
    assert.match(waved, /class="g-today-blocks"[^>]*role="img"[^>]*aria-label="Workout structure: 1 hard parts in 35m"/);
    assert.equal((waved.match(/class="g-step-fill" data-intensity="hard"/g) ?? []).length, 1);
    assert.equal((waved.match(/class="g-step-fill" data-intensity="easy"/g) ?? []).length, 2);
    assert.match(waved, /style="flex-grow:900"/, 'a block is as wide as its step is long');
    assert.match(waved, /class="g-today-watch[^"]*"[^>]*>.*On your watch/);
    assert.doesNotMatch(waved, /g-badge/, 'no chip row for the watch');

    // With the chart's structure: a set of three or more folds into one motif, and one row names every chapter.
    const { buildStructureSegments } = await server.ssrLoadModule('/src/app/components/planning/builder-structure.ts');
    const stepOf = (stepKey: string, extra: Record<string, unknown>) => ({ stepKey, stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 60, durationUnit: 'seconds', plannedNotes: '', repeatCount: null, children: [], ...extra });
    const structure = buildStructureSegments([
      stepOf('wu', { stepType: 'warmup', durationValue: 15, durationUnit: 'minutes' }),
      stepOf('set', { stepType: 'repeat', repeatCount: 6, children: [
        stepOf('on', { durationKind: 'distance', durationValue: 1000, durationUnit: 'meters', plannedNotes: '3:55' }),
        stepOf('off', { stepType: 'recover', durationValue: 90 }),
      ] }),
      stepOf('cd', { stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes' }),
    ]);
    const folded = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }), {
      stepSegments: segments,
      stepStructure: structure,
    });
    assert.equal((folded.match(/class="g-motif"/g) ?? []).length, 1);
    assert.equal((folded.match(/class="g-step-fill"/g) ?? []).length, 4, 'warm-up, one repetition (run + recovery), cool-down');
    assert.match(folded, /data-testid="today-step-names"/);
    assert.equal((folded.match(/class="g-ruler-name"/g) ?? []).length, 3);
    assert.match(folded, /data-main="true"[^>]*><span class="g-ruler-name">6\s×\s1\.00\skm</);
    assert.doesNotMatch(folded, /g-ruler-detail|g-step-pace/, 'one row of names, no lengths or paces');

    // A main part of single steps without a set (2K@3:50 › 500@3:22 › 1.5K@3:35): each block is as tall as its pace,
    // the fastest the tallest, like the chart. Before the fix every block was drawn full height.
    const progression = buildStructureSegments([
      stepOf('wu', { stepType: 'warmup', advancementType: 'lap_button_press', durationValue: null, durationUnit: '' }),
      stepOf('a', { durationKind: 'distance', durationValue: 2, durationUnit: 'km', plannedNotes: '3:50' }),
      stepOf('b', { durationKind: 'distance', durationValue: 0.5, durationUnit: 'km', plannedNotes: '3:22' }),
      stepOf('c', { durationKind: 'distance', durationValue: 1.5, durationUnit: 'km', plannedNotes: '3:35' }),
      stepOf('cd', { stepType: 'cooldown', advancementType: 'lap_button_press', durationValue: null, durationUnit: '' }),
    ]);
    const paced = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }), {
      stepSegments: segments,
      stepStructure: progression,
    });
    const heights = [...paced.matchAll(/class="g-step-fill"[^>]*style="[^"]*height:(\d+)%/g)].map((match) => Number(match[1]));
    assert.equal(heights.length, 3, 'the three paced steps carry a height');
    assert.ok(heights[1] > heights[2] && heights[2] > heights[0], `faster is taller (3:22 > 3:35 > 3:50): ${heights.join(', ')}`);

    // 2026-12-11: an open warm-up beside a 21-step main part got a few px and showed one clipped letter. A side
    // sliver too narrow even for the short name stays unnamed; the main part and a strides sliver keep theirs.
    const { rulerNameOf } = await server.ssrLoadModule('/src/app/components/home/TodayCard.tsx');
    assert.deepEqual(rulerNameOf('Warmup', null, false), { name: 'Warmup', spill: false }, 'before the width is known, the full name');
    assert.deepEqual(rulerNameOf('Warmup', 120, false), { name: 'Warmup', spill: false });
    assert.deepEqual(rulerNameOf('Warmup', 40, false), { name: 'War.', spill: false }, 'room for the short name');
    assert.deepEqual(rulerNameOf('Warmup', 6, false), { name: null, spill: false }, 'a sliver: no clipped letter');
    assert.deepEqual(rulerNameOf('4 × 100 m strides', 6, false), { name: 'Strides', spill: true });
    assert.equal(rulerNameOf('Main part · 21 segments', 6, true).name, 'Main part · 21 segments', 'the main part keeps its name');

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
    assert.match(rest, /g-wave-calm/, 'a calm line instead of a structure');
    assert.doesNotMatch(rest, /g-stretch"/, 'a rest day card is not one big button');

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

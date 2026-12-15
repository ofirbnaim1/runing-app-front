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
    const base = { steps: [], delivery: null, onOpenWorkout: noop, onOpenResult: noop, canOpenWorkout: true, date: new Date(2026, 9, 15, 12) };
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
    // Owner 2026-12-15: the estimate says its unit as a word, not a bare clock ("40:00", "53:36") and not a letter ("54m").
    const plain = (text: string) => text.replace(/[⁦-⁩]/g, '');
    assert.match(plain(html), /About 40 minutes</, 'estimated time, with its unit');
    assert.doesNotMatch(html, /40:00/);
    const { estimateText } = await server.ssrLoadModule('/src/app/components/home/TodayCard.tsx');
    assert.deepEqual([3216, 3600, 5400].map((seconds) => plain(estimateText(seconds))), ['About 54 minutes', 'About 1:00 hours', 'About 1:30 hours']);
    i18n.setLang('he');
    try {
      assert.deepEqual([3216, 5400].map((seconds) => plain(estimateText(seconds))), ['כ-54 דקות', 'כ-1:30 שעות']);
    } finally {
      i18n.setLang('en');
    }

    // After the runs: the result, the day totals and every run; one status chip.
    const done = render(buildTodayOverview({ workouts: [plan('morning', 'completed')], runs: [], todayKey: TODAY, today: todayBlock }));
    assert.match(done, /data-today-state="done"/);
    assert.match(done, /data-testid="today-totals"/);
    assert.match(done, />15\.00</, 'total distance');
    assert.match(done, />1:20:00</, 'total time');
    // Owner 2026-12-15: the time says its unit like the kilometres and the pace do, in the totals and in every run row.
    assert.match(done, /today-totals-time"><bdi dir="ltr"[^>]*>1:20:00<\/bdi><span class="g-today-big-unit">hr</, 'the total time carries its unit');
    assert.match(done, />(?:\d+:)?\d+:\d\d<\/bdi><span>(?:hr|min)</, 'each run row carries the unit of its time');
    const { clockUnit } = await server.ssrLoadModule('/src/app/components/home/TodayCard.tsx');
    assert.deepEqual([2712, 3599, 3600, 5579].map((seconds) => clockUnit(seconds)), ['min', 'min', 'hr', 'hr']);
    i18n.setLang('he');
    try {
      assert.deepEqual([2712, 5579].map((seconds) => clockUnit(seconds)), ["דק'", 'שע׳']);
    } finally {
      i18n.setLang('en');
    }
    assert.match(done, />5:20</, 'weighted pace');
    assert.match(done, /2 runs done today/);
    assert.doesNotMatch(done, /today-big-number/, 'no score for a day of several runs');

    // One linked run: the score is the big number, with the same structure chart under it.
    const linkedDone = render(buildTodayOverview({
      workouts: [plan('morning', 'completed')],
      runs: [],
      todayKey: TODAY,
      today: { date: TODAY, runs: [dashRun('run-morning', '06:30', 5, 1500, { isLinked: true, executionStatus: 'completed', complianceScore: 0.92 })] },
    }), { steps: [{ stepKey: 'r', stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 25, durationUnit: 'minutes', plannedNotes: '', repeatCount: null, children: [] }] });
    assert.match(linkedDone, /today-big-number"><bdi dir="ltr" class="g-num[^"]*">92%</);
    assert.match(linkedDone, /data-testid="today-step-bar"><div class="g-ss-wrap">/);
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
    // A treadmill run of today (owner 2026-12-12): the calibration button sits with "How was it?", in addition to the run page's own.
    const treadmillHtml = render(unplanned, { feedbackActivityId: 'solo', onRate: noop, treadmillActivityId: 'solo', onTreadmill: noop });
    assert.match(treadmillHtml, /data-testid="today-actions">.*How was it\?.*data-testid="today-treadmill">Treadmill pace calibration</, 'both buttons, the rating first');
    assert.match(render(unplanned, { treadmillActivityId: 'solo', onTreadmill: noop }), /data-testid="today-treadmill"/, 'the calibration stays after the run was rated');
    assert.doesNotMatch(unplannedHtml, /today-treadmill/, 'a run that is not a treadmill run has no calibration button');
    assert.doesNotMatch(render(unplanned, { treadmillActivityId: 'other', onTreadmill: noop }), /today-treadmill/, 'only for a run of today');

    // Planned only: the workout, no totals, no run list.
    const planned = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }));
    const withTarget = render(buildTodayOverview({ workouts: [plan('evening', 'planned', { targetSummary: '3:19 / 3:13 / 3:06' })], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }));
    assert.doesNotMatch(withTarget, /3:19 \/ 3:13|>Target</, 'no pace target on the Today card');
    assert.match(planned, /data-today-state="planned"/);
    assert.doesNotMatch(planned, /today-totals|today-runs/);
    assert.match(planned, /data-testid="today-big-number"><bdi dir="ltr" class="g-num">8\.00</, 'the distance is the one big number');
    assert.doesNotMatch(planned, /today-step-bar/, 'no blocks until the structure loads');

    // With the steps: the app's one structure chart (StructureStrip), the same as on the workout page. Every
    // repetition and every rest is drawn, nothing folded into a motif (owner 2026-12-15); the watch is a word in the header.
    const stepOf = (stepKey: string, extra: Record<string, unknown>) => ({ stepKey, stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 60, durationUnit: 'seconds', plannedNotes: '', repeatCount: null, children: [], ...extra });
    const steps = [
      stepOf('wu', { stepType: 'warmup', durationValue: 15, durationUnit: 'minutes' }),
      stepOf('set', { stepType: 'repeat', repeatCount: 6, children: [
        stepOf('on', { durationKind: 'distance', durationValue: 1000, durationUnit: 'meters', plannedNotes: 'vdot_threshold', resolvedPaceSecondsPerKm: 235 }),
        stepOf('off', { stepType: 'recover', durationValue: 90 }),
      ] }),
      stepOf('cd', { stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes' }),
    ];
    const waved = render(buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } }), {
      steps,
      delivery: { state: 'sent', tone: 'planned', title: 'On your watch', hint: '' },
    });
    assert.match(waved, /data-testid="today-step-bar"><div class="g-ss-wrap"><div class="g-ss[^"]*" role="img"[^>]*data-testid="structure-strip"/);
    assert.equal((waved.match(/class="g-ss-rep"/g) ?? []).length, 6, 'one bar a repetition');
    assert.equal((waved.match(/class="g-ss-rest"/g) ?? []).length, 6, 'and every rest');
    assert.doesNotMatch(waved, /g-motif|g-today-blocks|g-step-fill|g-ruler-name/, 'the old folded chart is gone');
    assert.doesNotMatch(waved, /data-tip=|tabindex/i, 'the card is the tap target: the bars are still');
    // Owner 2026-12-15: the name above the chart already says the main part, so it is not captioned again under it;
    // and the name has a row of its own (beside the big number it broke in two lines).
    assert.equal((waved.match(/class="g-ss-cap"/g) ?? []).length, 2, 'warm-up and cool-down only');
    assert.match(waved, /<h3 class="g-today-title min-w-0" data-testid="today-plan-title">.*<\/h3><div class="flex min-w-0 items-end justify-between gap-3">.*today-big-number/, 'the name first, the numbers under it');
    assert.doesNotMatch(waved, /g-today-watch|On your watch/, 'a sent workout says nothing in the header (owner 2026-12-15)');
    assert.doesNotMatch(waved, /g-badge/, 'no chip row for the watch');
    // Owner 2026-12-15: "it reaches your watch on the next sync" under "sent" is not needed; a failure keeps its reason.
    const planOnly = buildTodayOverview({ workouts: [plan('evening', 'planned')], runs: [], todayKey: TODAY, today: { date: TODAY, runs: [] } });
    const sentHint = render(planOnly, { delivery: { state: 'sent', tone: 'planned', title: 'Sent to Garmin', hint: 'It reaches your watch the next time it syncs.' } });
    assert.doesNotMatch(sentHint, /today-delivery-hint|next time it syncs/);
    assert.doesNotMatch(sentHint, /Sent to Garmin|g-today-watch/, 'nor the word in the header');
    const failedHint = render(planOnly, { delivery: { state: 'failed', tone: 'missed', title: "Couldn't send to Garmin", hint: 'You can still run it using the steps on this page.' } });
    assert.match(failedHint, /data-testid="today-delivery-hint">You can still run it/);
    assert.match(failedHint, /class="g-today-watch[^"]*"[^>]*>.*Couldn(&#x27;|')t send to Garmin/, 'a failed send is still said in the header');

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
      assert.match(he.replace(/[⁦-⁩]/g, ''), /כ-40 דקות</);
      const heDone = render(buildTodayOverview({ workouts: [plan('morning', 'completed')], runs: [], todayKey: TODAY, today: todayBlock }));
      assert.match(heDone, /בוצע/);
      assert.match(heDone, /שתי ריצות בוצעו היום/);
      const heUnplanned = render(unplanned, { feedbackActivityId: 'solo', onRate: noop });
      assert.match(heUnplanned, /לא מתוכנן/);
      assert.match(heUnplanned, /איך היה\?/);
      assert.match(render(unplanned, { treadmillActivityId: 'solo', onTreadmill: noop }), /כיול קצב במסילה/);
    } finally {
      i18n.setLang('en');
    }
  } finally {
    await server.close();
  }
});

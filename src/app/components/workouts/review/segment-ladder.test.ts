import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { BAND_END, BAND_START, dotPosition, scaleFit, segmentMark, endBlocks, extraAfterWorkout, ladderBlocks, ladderItems, ladderSummary, stridesRows, lapLabel, plannedLengthLabel, restAfter, segmentLengthLabel, setLengthLabel, setPartsLabel, setStats, setsName, summaryLead, targetTip, valueTone, wholeSummary } from './segment-ladder.ts';
import { getLang, setLang } from '../../../i18n/i18n.ts';
import type { StepBlock } from '../../../utils/plannedVsActualSummary.ts';

const pace = { targetUnit: 'pace' as const, targetFast: 335, targetSlow: 345, oneSided: false };
const hr = { targetUnit: 'hr' as const, targetFast: 140, targetSlow: 150, oneSided: false };

const block = (over: Partial<StepBlock>): StepBlock => ({
  key: `b${over.stepIndex ?? 0}`, stepIndex: 0, kind: 'work', repNumber: 1, status: 'in_range', splitLabel: '800 m',
  plannedDistanceKm: 0.8, plannedTimeSeconds: null, actualDistanceKm: 0.8, actualTimeSeconds: 270,
  ...pace, actualPaceSeconds: 338, avgHr: 160, deviation: 0, widthPercent: 10, completionShare: 1, partial: false, workLabel: 'rep',
  ...over,
});

test('the dot sits inside the band in range and outside it by how far the value missed', () => {
  assert.equal(dotPosition(335, pace), BAND_START);
  assert.equal(dotPosition(345, pace), BAND_END);
  assert.equal(dotPosition(340, pace), 50);
  assert.ok(dotPosition(325, pace)! < BAND_START);
  assert.ok(dotPosition(360, pace)! > BAND_END);
  assert.equal(dotPosition(200, pace), 4);
  assert.equal(dotPosition(500, pace), 96);
  assert.equal(dotPosition(null, pace), null);
  assert.equal(dotPosition(300, { targetUnit: null, targetFast: null, targetSlow: null, oneSided: false }), null);
});

test('the tolerance widens the band the way the server judges it', () => {
  const single = { targetUnit: 'pace' as const, targetFast: 201, targetSlow: 201, oneSided: false, tolerance: 5 };
  assert.equal(valueTone(200, single), 'good');
  assert.equal(valueTone(205, single), 'good');
  assert.equal(valueTone(195, single), 'fast');
  assert.equal(dotPosition(196, single), BAND_START);
  assert.equal(dotPosition(206, single), BAND_END);
});

test('the row follows the server verdict so the colours match the hit count', () => {
  const single = { targetUnit: 'pace' as const, targetFast: 201, targetSlow: 201, oneSided: false, tolerance: 0 };
  assert.deepEqual(segmentMark(200, { ...single, status: 'in_range', deviation: 0 }), { position: BAND_START, tone: 'good' });
  assert.equal(segmentMark(201, { ...single, status: 'slight', deviation: 4 })!.tone, 'slow');
  assert.equal(segmentMark(190, { ...single, status: 'slight', deviation: -11 })!.tone, 'fast');
});

test('heart rate above the range is the fast side, below it the slow side', () => {
  assert.equal(valueTone(160, hr), 'fast');
  assert.equal(valueTone(130, hr), 'slow');
  assert.equal(valueTone(145, hr), 'good');
  assert.equal(valueTone(325, pace), 'fast');
  assert.equal(valueTone(360, pace), 'slow');
});

test('a one-sided easy target is in range when slower, out only when faster', () => {
  const easy = { targetUnit: 'pace' as const, targetFast: 350, targetSlow: 350, oneSided: true };
  assert.equal(valueTone(370, easy), 'good');
  assert.equal(valueTone(330, easy), 'fast');
});

test('planned length labels: meters below 1 km, km with one decimal, else the planned split', () => {
  assert.match(plannedLengthLabel({ plannedDistanceKm: 0.4, splitLabel: '' }), /^400 /);
  assert.match(plannedLengthLabel({ plannedDistanceKm: 1.2, splitLabel: '' }), /^1\.2 /);
  assert.match(plannedLengthLabel({ plannedDistanceKm: 2, splitLabel: '' }), /^2\.0 /);
  assert.equal(plannedLengthLabel({ plannedDistanceKm: null, splitLabel: '90 sec' }), '90 sec');
});

test('a distance segment always shows the distance run, like Garmin; not run or timed keeps the plan', () => {
  assert.match(segmentLengthLabel(block({ plannedDistanceKm: 4, actualDistanceKm: 0.84, status: 'big' })), /^0\.84 /);
  assert.match(segmentLengthLabel(block({ plannedDistanceKm: 1.2, actualDistanceKm: 4.26 })), /^4\.26 /);
  assert.match(segmentLengthLabel(block({ plannedDistanceKm: 0.8, actualDistanceKm: 0.83 })), /^0\.83 /);
  assert.match(segmentLengthLabel(block({ plannedDistanceKm: 5, actualDistanceKm: 5 })), /^5\.00 /);
  assert.equal(segmentLengthLabel(block({ plannedDistanceKm: null, actualDistanceKm: 0.31, splitLabel: '90 sec' })), '90 sec');
  assert.match(segmentLengthLabel(block({ plannedDistanceKm: 4, actualDistanceKm: null, status: 'not_run' })), /^4\.0 /);
});

test('the summary names the length of equal reps once, counts hits, sums distance and averages pace', () => {
  const reps = Array.from({ length: 10 }, (_, i) => block({ stepIndex: i * 2 + 1, status: i < 8 ? 'in_range' : 'slight' }));
  const summary = ladderSummary(reps);
  assert.match(summary.name, /^800 /);
  assert.doesNotMatch(summary.name, /10/);
  assert.equal(summary.hits, '8/10');
  assert.equal(summary.distanceKm!.toFixed(1), '8.0');
  assert.equal(summary.avgPace, '5:38');
  // The total time of the ones done (owner 2026-11-14), for the line of a picked type.
  assert.equal(summary.timeSeconds, reps.reduce((sum, rep) => sum + (rep.actualTimeSeconds ?? 0), 0));
  assert.equal(ladderSummary([block({ status: 'not_run', actualTimeSeconds: null })]).timeSeconds, null);
  const mixed = ladderSummary([block({ plannedDistanceKm: 0.4 }), block({ plannedDistanceKm: 2 })]);
  assert.equal(mixed.name, '');
  assert.equal(ladderSummary([block({})]).name, '');
});

test('segments by feel are not counted in target (owner 2026-11-30: 4 × 30 s "Fast" hills showed "4/4 in target")', () => {
  const feel = { targetUnit: null, targetFast: null, targetSlow: null, targetLabel: 'fast' };
  const hills = Array.from({ length: 4 }, (_, i) => block({ stepIndex: i * 2 + 9, status: 'in_range', ...feel }));
  assert.equal(ladderSummary(hills).hits, '');
  // A workout mixing paced reps and a feel segment counts only the paced ones.
  assert.equal(ladderSummary([block({ stepIndex: 1 }), block({ stepIndex: 3, status: 'slight' }), block({ stepIndex: 5, ...feel })]).hits, '1/2');
});

test('"All" sums every step run and the running after the workout (owner 2026-11-21)', () => {
  const steps = [
    block({ stepIndex: 0, kind: 'warmup', actualDistanceKm: 3, actualTimeSeconds: 1080 }),
    block({ stepIndex: 1, actualDistanceKm: 1, actualTimeSeconds: 240 }),
    block({ stepIndex: 2, kind: 'recovery', actualDistanceKm: 0.2, actualTimeSeconds: 90 }),
    block({ stepIndex: 3, status: 'not_run', actualDistanceKm: 1, actualTimeSeconds: 240 }),
  ];
  const all = wholeSummary(steps, { distanceKm: 0.8, paceSeconds: 330, avgHr: 150 });
  assert.equal(all.distanceKm!.toFixed(2), '5.00');
  assert.equal(all.timeSeconds, 1080 + 240 + 90 + 264);
  assert.equal(all.avgPace, '5:35');
  assert.deepEqual(wholeSummary([], null), { distanceKm: null, timeSeconds: null, avgPace: '' });
});

test('the ladder holds the work, the ends list the warm-up and cool-down, each rep finds the rest after it', () => {
  const blocks = [
    block({ stepIndex: 0, kind: 'warmup', repNumber: null }),
    block({ stepIndex: 1 }),
    block({ stepIndex: 2, kind: 'recovery', repNumber: null, actualTimeSeconds: 55, avgHr: 150 }),
    block({ stepIndex: 3 }),
    block({ stepIndex: 4, kind: 'recovery', repNumber: null, actualTimeSeconds: 65, avgHr: 160 }),
    block({ stepIndex: 5, kind: 'cooldown', repNumber: null }),
  ];
  assert.deepEqual(ladderBlocks(blocks).map((b) => b.stepIndex), [1, 3]);
  assert.deepEqual(endBlocks(blocks).map((b) => b.stepIndex), [0, 5]);
  assert.equal(restAfter(blocks, blocks[1])?.stepIndex, 2);
  assert.equal(restAfter(blocks, blocks[3])?.stepIndex, 4);
  assert.equal(restAfter(blocks, blocks[0]), null);
  assert.equal(restAfter(blocks, blocks[5]), null);
  const easy = [block({ stepIndex: 0, kind: 'warmup' }), block({ stepIndex: 1, kind: 'cooldown' })];
  assert.deepEqual(ladderBlocks(easy).map((b) => b.stepIndex), [0, 1]);
  assert.deepEqual(endBlocks(easy), []);
});

test('the target shows only in the tip: a single pace, a range, one-sided or heart rate', () => {
  assert.match(targetTip({ ...pace }), /5:35–5:45/);
  assert.match(targetTip({ ...pace, targetFast: 201, targetSlow: 201, tolerance: 5 }), /3:21.*3:16–3:26/);
  assert.match(targetTip({ ...pace, tolerance: 5 }), /5:35–5:45.*5:30–5:50/);
  assert.match(targetTip({ ...hr, tolerance: 5 }), /140–150.*135–155/);
  assert.match(targetTip({ ...pace, targetFast: 340, targetSlow: 340 }), /5:40/);
  assert.doesNotMatch(targetTip({ ...pace, targetFast: 340, targetSlow: 340 }), /–/);
  assert.match(targetTip({ ...pace, targetFast: 350, targetSlow: 350, oneSided: true }), /5:50\+/);
  assert.match(targetTip(hr), /140–150/);
  assert.equal(targetTip({ targetUnit: null, targetFast: null, targetSlow: null, oneSided: false }), '');
});

test('laps are numbered by km, a short remainder by its length', () => {
  assert.match(lapLabel(2, 1000), /2/);
  assert.match(lapLabel(3, 500), /^500 /);
});

test('the card shows the one neutral summary line, without the target', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { SegmentsTable } = await server.ssrLoadModule('/src/app/components/workouts/review/ReviewCards.tsx');
    const blocks = [
      block({ stepIndex: 0, kind: 'warmup', repNumber: null, targetUnit: null, targetLabel: 'easy' }),
      ...Array.from({ length: 10 }, (_, i) => block({ key: `r${i}`, stepIndex: i + 1, status: i < 8 ? 'in_range' : 'slight' })),
    ];
    const html = renderToStaticMarkup(createElement(SegmentsTable, { blocks }));
    assert.match(html, /data-testid="review-segments-summary"/);
    assert.doesNotMatch(html, /10 ×/);
    assert.match(html, /5:38/);
    // "All" lists the warm-up too, so the title is plain and the line sums the whole workout (owner 2026-11-21);
    // "Segments, main part" and the "800 m" lead belong to the "Run" chip.
    assert.match(html, /<h2 id="review-segments-heading" class="g-h3 m-0">(מקטעים|Segments)<\/h2>/);
    const summaryLine = html.match(/data-testid="review-segments-summary">([^<]*)</)?.[1] ?? '';
    assert.doesNotMatch(summaryLine, /5:35–5:45/);
    assert.match(summaryLine, /^8\/10 /);
    // The km total is exact to two places, like the watch (owner 2026-11-18: 10.04, not 10.0): 10 reps + warm-up.
    assert.match(summaryLine, / 8\.80 /);
    assert.match(summaryLine, /(total time|זמן כולל) ⁦49:30⁩$/);
    // One type only (no chips): the ladder is the whole list, its line keeps the length lead and the main part's sums.
    const reps = blocks.slice(1);
    const plain = renderToStaticMarkup(createElement(SegmentsTable, { blocks: reps })).match(/data-testid="review-segments-summary">([^<]*)</)?.[1] ?? '';
    assert.match(plain, /^800 [^·]* · 8\/10 /);
    assert.match(plain, / 8\.00 /);
    assert.match(plain, /(total time|זמן כולל) ⁦45:00⁩$/);
    const body = renderToStaticMarkup(createElement(SegmentsTable, { blocks }));
    assert.equal((body.match(/class="g-ladder-row g-ladder-rep/g) ?? []).length, 10);
    assert.match(body, /data-testid="review-segments-legend"/);
    // A warm-up with no pace target names its effort where a rep has its target bar (owner 2026-11-30).
    assert.match(body, /data-testid="review-segment-0">.*?<span class="g-ladder-track g-ladder-track-word"><bdi>(קל|Easy)<\/bdi><\/span>/);
    // One table (owner 2026-11-30): the warm-up is a row of it, before the first rep; no second list.
    assert.doesNotMatch(body, /data-testid="review-segments-ends"/);
    const table = body.slice(body.indexOf('data-testid="review-segments-table"'));
    assert.ok(table.indexOf('data-testid="review-segment-0"') > 0 && table.indexOf('data-testid="review-segment-0"') < table.indexOf('data-testid="review-segment-1"'));
    assert.equal((body.match(/class="g-ladder-dot"/g) ?? []).length, 10);
    assert.doesNotMatch(body, /role="tooltip"/);
    // Fast on the left in either direction; no chevron where there is nothing to open, no rests line.
    assert.match(body, /class="g-ladder-dot"[^>]*style="left:/);
    assert.doesNotMatch(body, /<button[^>]*class="g-ladder-chev"/);
    // Every row shows time and distance like Garmin's laps (owner 2026-11-18); the planned one is bold.
    assert.match(body, /<span class="g-ladder-time" aria-hidden="true">(זמן|Time)<\/span>/);
    assert.match(body, /<span class="g-ladder-dist" aria-hidden="true">(מרחק|Distance)/);
    assert.match(body, /data-testid="review-segment-1">.*?<span class="g-ladder-time"><bdi dir="ltr">4:30<\/bdi><\/span><span class="g-ladder-dist is-lead"><bdi dir="ltr">0\.80<\/bdi>/);
    assert.doesNotMatch(body, /class="g-ladder-label/);
    const withRest = [blocks[1], block({ key: 'rest', stepIndex: 2, kind: 'recovery', repNumber: null, actualTimeSeconds: 60 }), blocks[2]];
    const restBody = renderToStaticMarkup(createElement(SegmentsTable, { blocks: withRest }));
    // The recovery is its own row right under its rep, as Garmin lists it (owner 2026-11-30), not behind a chevron.
    assert.equal((restBody.match(/<button[^>]*class="g-ladder-chev"/g) ?? []).length, 0);
    assert.ok(restBody.indexOf('data-testid="review-segment-1-rest"') > restBody.indexOf('data-testid="review-segment-1"'));
    assert.ok(restBody.indexOf('data-testid="review-segment-1-rest"') < restBody.indexOf('data-testid="review-segment-2"'));
    // A set row shows only its time and distance, no length repeated under them (owner 2026-11-27); its steps stay behind the chevron.
    const step = (stepIndex: number, minutes: number) => block({
      stepIndex, key: `t${stepIndex}`, plannedDistanceKm: null, plannedTimeSeconds: minutes * 60, splitLabel: `${minutes} min`,
      actualDistanceKm: minutes * 0.22, actualTimeSeconds: minutes * 60, repeat: { parentStepIndex: 10, iteration: 1, count: 1 },
    });
    const setBody = renderToStaticMarkup(createElement(SegmentsTable, { blocks: [step(11, 2), step(12, 1), step(13, 1), step(14, 1)] }));
    assert.match(setBody, /class="g-ladder-time is-lead"><bdi dir="ltr">5:00<\/bdi><\/span>/);
    assert.doesNotMatch(setBody, /g-ladder-cell-note"><bdi>5m/);
    assert.match(setBody, /class="g-ladder-dist"><bdi dir="ltr">1\.10<\/bdi>/);
    assert.doesNotMatch(setBody, /class="g-ladder-set-parts"/);
    assert.doesNotMatch(setBody, /<bdi>2\+1\+1\+1<\/bdi>/);
  } finally {
    await server.close();
  }
});

test('one table in workout order: warm-up, rep, cool-down, each named; done/planned only where a part fell short (owner 2026-11-30)', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { SegmentsTable, shortOf } = await server.ssrLoadModule('/src/app/components/workouts/review/ReviewCards.tsx');
    // Rounding slack: 9:59.6 of 10:00 is done; a missing value against a plan is short.
    assert.equal(shortOf(599.6, 600, 1), false);
    assert.equal(shortOf(62.6, 600, 1), true);
    assert.equal(shortOf(0.398, 0.4, 0.005), false);
    assert.equal(shortOf(null, 0.4, 0.005), true);
    assert.equal(shortOf(120, null, 1), false);
    const timed = { plannedDistanceKm: null, splitLabel: '10m' };
    const blocks = [
      // Idan 2026-11-21: stopped the warm-up after a minute of ten, and the cool-down after 20 s of five.
      block({ ...timed, key: 'w', stepIndex: 0, kind: 'warmup', repNumber: null, plannedTimeSeconds: 600, actualTimeSeconds: 62.6, actualDistanceKm: 0.07 }),
      block({ key: 'r1', stepIndex: 1 }),
      block({ ...timed, key: 'c', stepIndex: 2, kind: 'cooldown', repNumber: null, plannedTimeSeconds: 300, actualTimeSeconds: 300, actualDistanceKm: 0.9 }),
    ];
    const html = renderToStaticMarkup(createElement(SegmentsTable, { blocks }));
    assert.doesNotMatch(html, /review-segments-ends/);
    // One header for the whole table, the name column after the number.
    assert.match(html, /<span class="g-ladder-name"><span aria-hidden="true">(מקטע|Segment)<\/span><\/span><span class="g-ladder-time" aria-hidden="true">/);
    // In the order run: warm-up, the rep, cool-down.
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    assert.ok(at('review-segment-0') < at('review-segment-1') && at('review-segment-1') < at('review-segment-2'));
    // Cut short: "1:03/10:00" (whole seconds, owner 2026-11-23). Completed: only "5:00", never "5:00/5:00".
    assert.match(html, /data-testid="review-segment-0"><span class="g-ladder-num" aria-hidden="true"><\/span><span class="g-ladder-name"><bdi class="g-ladder-name-text">(חימום|Warm-up)<\/bdi><\/span><span class="g-ladder-time"[^>]*><bdi dir="ltr">1:03<span class="g-ladder-of">\/10:00<\/span><\/bdi>/);
    assert.match(html, /data-testid="review-segment-2"><span class="g-ladder-num" aria-hidden="true"><\/span><span class="g-ladder-name"><bdi class="g-ladder-name-text">(שחרור|Cool-down)<\/bdi><\/span><span class="g-ladder-time"[^>]*><bdi dir="ltr">5:00<\/bdi>/);
    assert.equal((html.match(/class="g-ladder-of"/g) ?? []).length, 1);
    // Only the main rep carries a number.
    assert.equal((html.match(/class="g-ladder-num"><span>/g) ?? []).length, 1);
  } finally {
    await server.close();
  }
});

test('warm-up, strides and cool-down open to their splits, and strides have a filter chip (owner 2026-11-30)', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { SegmentsTable } = await server.ssrLoadModule('/src/app/components/workouts/review/ReviewCards.tsx');
    const lap = (lapIndex: number, distanceKm: number, timeSeconds: number, step: number) => ({
      lapIndex, distanceKm, timeSeconds, exactTimeSeconds: timeSeconds, avgHr: 150, time: '', avgPace: '', workoutStepIndex: step, lapTrigger: 'distance', intensity: 'Warmup',
    });
    const stride = (stepIndex: number, iteration: number) => block({
      stepIndex, key: `s${stepIndex}`, plannedDistanceKm: 0.1, splitLabel: '100 m', actualDistanceKm: 0.1, actualTimeSeconds: 27, actualPaceSeconds: 270,
      repeat: { parentStepIndex: 90, iteration, count: 4 },
    });
    const blocks = [
      // Tamara 2026-11-30: a 20m warm-up of three km laps, 4 strides, the main set, a cool-down of one lap only.
      block({ key: 'w', stepIndex: 0, kind: 'warmup', repNumber: null, plannedDistanceKm: null, plannedTimeSeconds: 1200, actualTimeSeconds: 1199, actualDistanceKm: 2.92,
        laps: [lap(0, 1, 431, 0), lap(1, 1, 409, 0), lap(2, 0.92, 359, 0)] }),
      stride(1, 1), stride(2, 2), stride(3, 3), stride(4, 4),
      block({ key: 'r1', stepIndex: 5 }),
      block({ key: 'c', stepIndex: 9, kind: 'cooldown', repNumber: null, plannedDistanceKm: null, plannedTimeSeconds: 600, actualTimeSeconds: 600, actualDistanceKm: 1.5,
        laps: [lap(9, 1.5, 600, 9)] }),
    ];
    const html = renderToStaticMarkup(createElement(SegmentsTable, { blocks }));
    const row = (testId: string) => html.slice(html.indexOf(`data-testid="${testId}"`), html.indexOf('</div>', html.indexOf(`data-testid="${testId}"`)));
    // A chevron beside the warm-up and the strides; a cool-down of a single lap has nothing to open.
    assert.match(row('review-segment-0'), /<button[^>]*class="g-ladder-chev"[^>]*aria-expanded="false"/);
    assert.match(row('review-strides-1'), /<button[^>]*class="g-ladder-chev"[^>]*aria-expanded="false"/);
    assert.doesNotMatch(row('review-segment-9'), /class="g-ladder-chev"/);
    // Closed until opened: no split rows yet.
    assert.doesNotMatch(html, /review-segment-0-km-|review-strides-1-split-/);
    // Strides show their own distance and pace however fast (owner 2026-11-30): 4 × 27 s over 0.40 km is 4:30.
    assert.match(row('review-strides-1'), /data-testid="review-strides-distance-1"><bdi dir="ltr">0\.40/);
    assert.match(row('review-strides-1'), /data-testid="review-strides-pace-1">4:30</);
    // All in one table, in the order run: warm-up, Strides, the rep, cool-down.
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    assert.ok(at('review-segment-0') < at('review-strides-1') && at('review-strides-1') < at('review-segment-5') && at('review-segment-5') < at('review-segment-9'));
    // Every segment type has its chip, strides counted one by one.
    const filter = html.slice(html.indexOf('data-testid="review-segments-type-filter"'));
    assert.match(filter, /<bdi>Strides<\/bdi><span class="g-ladder-chip-count">4<\/span>/);
  } finally {
    await server.close();
  }
});

test('a pass of a multi-step repeat is one set row; a plain repeat keeps a row per rep; strides never appear', () => {
  const timed = (stepIndex: number, minutes: number, iteration: number) => block({
    stepIndex, key: `t${stepIndex}`, plannedDistanceKm: null, plannedTimeSeconds: minutes * 60, splitLabel: `${minutes} min`,
    actualDistanceKm: minutes * 0.22, actualTimeSeconds: minutes * 60, repeat: { parentStepIndex: 10, iteration, count: 2 },
  });
  const stride = (stepIndex: number, iteration: number) => block({
    stepIndex, key: `s${stepIndex}`, plannedDistanceKm: 0.1, splitLabel: '100 m', repeat: { parentStepIndex: 2, iteration, count: 3 },
  });
  const ladder = [stride(3, 1), stride(5, 2), stride(7, 3), timed(11, 2, 1), timed(12, 1, 1), timed(13, 1, 1), timed(14, 1, 1), timed(15, 2, 2), timed(16, 1, 2), timed(17, 1, 2), timed(18, 1, 2)];
  const items = ladderItems(ladder);
  assert.deepEqual(items.map((item) => item.kind), ['set', 'set']);
  const set = items[0] as Extract<typeof items[number], { kind: 'set' }>;
  assert.equal(set.blocks.length, 4);
  assert.match(setLengthLabel(set.blocks), /^5m/);
  assert.equal(setPartsLabel(set.blocks), '2+1+1+1');
  assert.match(setsName(items), /^2 × 5m/);

  // 10 × 400 m with rests: one work step per pass, so a row per rep.
  const reps = [1, 2, 3].map((iteration) => block({ stepIndex: iteration * 2, key: `r${iteration}`, plannedDistanceKm: 0.4, repeat: { parentStepIndex: 1, iteration, count: 3 } }));
  assert.deepEqual(ladderItems(reps).map((item) => item.kind), ['single', 'single', 'single']);
});

test('the summary lead with a Latin unit is isolated in a Hebrew line, so the km after it is not pulled into it', () => {
  // Owner 2026-12-15: "5 × 5m · 3.75 ק"מ" was drawn as "5 × 3.75 · 5m", read as "3.75 times 5".
  const before = getLang();
  setLang('he');
  try {
    assert.equal(summaryLead('5 × 5m'), '⁦5 × 5m⁩');
    assert.equal(summaryLead('6 × 90s'), '⁦6 × 90s⁩');
    assert.equal(summaryLead('90s'), '⁦90s⁩');
    // A Hebrew lead reads right-to-left with the rest of the line as it is.
    assert.equal(summaryLead('800 מ\''), '800 מ\'');
    assert.equal(summaryLead('5 × 1.2 ק"מ'), '5 × 1.2 ק"מ');
    assert.equal(summaryLead(null), null);
  } finally {
    setLang(before);
  }
  // Both leads of the line (the main part's and the rests') go through it.
  const card = readFileSync(new URL('./ReviewCards.tsx', import.meta.url), 'utf8');
  assert.match(card, /const summary = \[\s*summaryLead\(lead\),/);
});

test('a set row shows total pace and time-weighted heart rate', () => {
  const blocks = [
    block({ stepIndex: 1, actualDistanceKm: 0.5, actualTimeSeconds: 120, actualPaceSeconds: 240 }),
    block({ stepIndex: 2, actualDistanceKm: 0.2, actualTimeSeconds: 60, actualPaceSeconds: 300 }),
  ];
  const stats = setStats(blocks, (b) => (b.stepIndex === 1 ? 150 : 162));
  assert.equal(Math.round(stats.paceSeconds!), Math.round(180 / 0.7));
  assert.equal(stats.hr, 154);
});

test('set and main-part pace use the server pace, not the distance rounded to 10 m', () => {
  // 2026-10-19 fartlek: 60 s laps of 185 m and 148 m are stored as 0.19 and 0.15 km.
  const blocks = [
    block({ stepIndex: 1, kind: 'work', actualDistanceKm: 0.19, actualTimeSeconds: 60, actualPaceSeconds: 324 }),
    block({ stepIndex: 2, kind: 'work', actualDistanceKm: 0.15, actualTimeSeconds: 60, actualPaceSeconds: 404 }),
  ];
  const expected = 120 / (60 / 324 + 60 / 404);
  assert.equal(Math.round(setStats(blocks, () => null).paceSeconds!), Math.round(expected));
  assert.equal(ladderSummary(blocks).avgPace, `${Math.floor(Math.round(expected) / 60)}:${String(Math.round(expected) % 60).padStart(2, '0')}`);
});

const lap = (lapIndex: number, distanceKm: number, timeSeconds: number, avgHr: number) =>
  ({ lapIndex, distanceKm, timeSeconds, avgHr, time: '', avgPace: '', workoutStepIndex: 0, lapTrigger: null, intensity: null }) as never;

test('running after the last plan lap becomes one row; laps before the end and slivers do not', () => {
  const groups = [{ actualLaps: [lap(0, 2, 720, 140), lap(5, 1.5, 540, 150)] }] as never;
  const extra = extraAfterWorkout({ groups, unassignedActualLaps: [lap(3, 0.2, 60, 170), lap(6, 1, 330, 150), lap(7, 1, 330, 160)] });
  assert.deepEqual(extra, { distanceKm: 2, paceSeconds: 330, avgHr: 155 });
  assert.equal(extraAfterWorkout({ groups, unassignedActualLaps: [lap(6, 0.05, 20, 150)] }), null);
  assert.equal(extraAfterWorkout({ groups, unassignedActualLaps: [] }), null);
  assert.equal(extraAfterWorkout({ groups: [], unassignedActualLaps: [lap(6, 3, 900, 150)] }), null);
  assert.equal(extraAfterWorkout(null), null);
});

test('the "Segments, main part" card is always open: no fold toggle', () => {
  const source = readFileSync(new URL('./ReviewCards.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /review-segments-toggle|setCardOpen|cardOpen/);
  assert.match(source, /<div id="review-segments-body"/);
});

test('strides are never reps of the ladder; they have a row of their own with pace (owner 2026-11-30)', () => {
  const stride = (stepIndex: number, iteration: number) => block({
    stepIndex, key: `s${stepIndex}`, kind: 'work', plannedDistanceKm: 0.1, splitLabel: '100 m', repeat: { parentStepIndex: 2, iteration, count: 4 },
  });
  // Easy 30 min + 4 × 100 m strides: the ladder is the easy run alone, strides are not counted anywhere on it.
  const easy = block({ stepIndex: 0, key: 'e0', kind: 'work', plannedDistanceKm: null, plannedTimeSeconds: 1800, splitLabel: '30 min', actualDistanceKm: 5, actualTimeSeconds: 1800 });
  const ladder = ladderBlocks([easy, stride(3, 1), stride(5, 2), stride(7, 3), stride(9, 4)]);
  assert.deepEqual(ladder.map((b) => b.stepIndex), [0]);
  assert.deepEqual(ladderItems(ladder).map((item) => item.kind), ['single']);
  // Intervals with strides in the warm-up: the reps stay, the strides go.
  const reps = [1, 2, 3].map((iteration) => block({ stepIndex: 10 + iteration, key: `r${iteration}`, kind: 'work', plannedDistanceKm: 1, repeat: { parentStepIndex: 10, iteration, count: 3 } }));
  assert.deepEqual(ladderBlocks([stride(3, 1), stride(5, 2), ...reps]).map((b) => b.stepIndex), [11, 12, 13]);
  // They move under the ladder, beside the warm-up and cool-down: one row per strides group, with how many were run.
  const rows = stridesRows([easy, stride(3, 1), stride(5, 2), stride(7, 3), { ...stride(9, 4), status: 'not_run' }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].blocks.length, 4);
  assert.equal(rows[0].done, 3);
  assert.equal(rows[0].stepIndex, 3);
  // The row reads "strides" with the total distance and time of the ones run (owner 2026-11-02); no count, pace or HR.
  const timed = (stepIndex: number, iteration: number) => ({ ...stride(stepIndex, iteration), actualDistanceKm: 0.1, actualTimeSeconds: 21 });
  const totals = stridesRows([timed(3, 1), timed(5, 2), timed(7, 3), { ...timed(9, 4), status: 'not_run' as const }]);
  assert.equal(totals[0].distanceKm, 0.3);
  assert.equal(totals[0].timeSeconds, 63);
  // Their heart rate, weighted by time (owner 2026-11-17); none when no stride has one.
  const withHr = stridesRows([{ ...timed(3, 1), avgHr: 140 }, { ...timed(5, 2), actualTimeSeconds: 42, avgHr: 152 }, { ...timed(7, 3), avgHr: null }]);
  assert.equal(withHr[0].avgHr, 148);
  assert.equal(stridesRows([{ ...timed(3, 1), avgHr: null }])[0].avgHr, null);
  const source = readFileSync(new URL('./ReviewCards.tsx', import.meta.url), 'utf8');
  // The Strides row has every column, pace too, however fast (owner 2026-11-30); no count. Once opened, each stride
  // and the recovery after it is a row with its own pace.
  const stridesStart = source.indexOf('data-testid={`review-strides-${row.stepIndex}`}');
  const stridesLi = source.slice(stridesStart, source.indexOf('</div>', stridesStart));
  const stridesOpen = source.slice(stridesStart, source.indexOf('const extraRow', stridesStart));
  assert.doesNotMatch(stridesLi, /×/);
  assert.match(stridesLi, /paceClock\(pace\)/);
  assert.match(stridesOpen, /<SubRow [^>]*paceSeconds=\{block\.actualPaceSeconds\}/);
  assert.match(stridesOpen, /restAfter\(blocks, block\)/);
  assert.match(stridesOpen, /<SubRow [^>]*rest name=\{t\('Recovery'\)\}[^>]*paceSeconds=\{rest\.actualPaceSeconds\}/);
  assert.match(stridesLi, /row\.avgHr/);
  // Written "Strides", as everywhere in the app (term-strides).
  assert.match(stridesLi, /name=\{t\('Strides'\)\}/);
  assert.match(stridesLi, /row\.distanceKm/);
  assert.match(stridesLi, /seconds=\{row\.timeSeconds\}/);
});

test('the bar header is one line when its three words fit, two lines only when they do not (owner 2026-11-30)', () => {
  const words = { fast: 22, target: 19, slow: 22 };
  assert.equal(scaleFit(words, 76), 'one');
  assert.equal(scaleFit(words, 71), 'one');
  assert.equal(scaleFit(words, 70), 'two');
  assert.equal(scaleFit(words, 46), 'two');
  assert.equal(scaleFit(words, 45), 'target');
});

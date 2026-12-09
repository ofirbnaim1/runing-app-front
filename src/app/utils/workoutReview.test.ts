import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { StepBlock } from './plannedVsActualSummary.ts';
import type { PlanStepSpan } from './planOverlay.ts';
import {
  buildInsights,
  buildReviewPillars,
  buildReviewSentence,
  defaultSelectedStep,
  findFastestKm,
  hardZoneTime,
  estimatePlannedSeconds,
  isProgressionRun,
  mainSegmentBadge,
  reviewGrade,
  lapSegmentKms,
  splitSegmentKms,
  zoneOfHr,
} from './workoutReview.ts';

function block(partial: Partial<StepBlock> & { stepIndex: number }): StepBlock {
  return {
    key: `step-${partial.stepIndex}`, kind: 'work', repNumber: null, status: 'in_range', splitLabel: '1.5 km',
    plannedDistanceKm: 1.5, plannedTimeSeconds: null, actualDistanceKm: 1.5, actualTimeSeconds: 355,
    targetUnit: 'pace', targetFast: 235, targetSlow: 240, oneSided: false, actualPaceSeconds: 237, avgHr: 168,
    deviation: 0, widthPercent: 10, completionShare: 1, partial: false, workLabel: 'rep', ...partial,
  };
}

const reps = (devs: number[], paces: number[]) => devs.map((deviation, i) => block({
  stepIndex: i * 2 + 1, repNumber: i + 1, deviation,
  status: deviation === 0 ? 'in_range' : Math.abs(deviation) <= 10 ? 'slight' : 'big',
  actualPaceSeconds: paces[i],
}));

test('grade words and ring tones follow the approved bands', () => {
  assert.deepEqual(reviewGrade(88), { word: 'Very good', tone: 'good' });
  assert.equal(reviewGrade(90)?.word, 'Excellent');
  assert.deepEqual(reviewGrade(72), { word: 'Good', tone: 'partial' });
  assert.equal(reviewGrade(60)?.word, 'Fair');
  assert.deepEqual(reviewGrade(59), { word: 'Needs work', tone: 'missed' });
  assert.equal(reviewGrade(null), null);
});

test('pillars prefer the server fields and fall back to the older ones; no consistency part (2026-11-22)', () => {
  const blocks = reps([-3, 0, 0, 0, 4], [232, 236, 238, 237, 244]);
  // An old stored result may still carry consistency: it is ignored.
  const v4 = buildReviewPillars({ paceScore: 95, completionScore: 100, consistencyScore: 50, consistencySeconds: 6 } as never, blocks);
  assert.deepEqual(v4, { pace: 95, completion: 100, progression: null });
  const old = buildReviewPillars({ paceAccuracy: 0.91, stepsCompleted: 4, stepsCount: 5 }, blocks);
  assert.deepEqual(old, { pace: 91, completion: 80, progression: null });
});

test('the sentence counts reps in range and close ones', () => {
  const blocks = reps([-3, 0, 0, 0, 4], [232, 236, 238, 237, 244]);
  const pillars = { pace: 95, completion: 100 };
  assert.equal(buildReviewSentence(blocks, pillars), '3 of 5 reps in the target range, and 2 close to it. The volume was completed in full.');
  const missed = [...blocks.slice(0, 3), block({ stepIndex: 9, repNumber: 4, status: 'not_run', deviation: null })];
  assert.equal(buildReviewSentence(missed, pillars), '3 of 4 reps were run.');
});

test('a single main segment reports its pace against the range', () => {
  const blocks = [block({ stepIndex: 1, repNumber: 1, deviation: 4, status: 'slight', actualPaceSeconds: 244 })];
  assert.equal(buildReviewSentence(blocks, { pace: 80, completion: 90 }), 'The main segment at 4:04, 4s slower than the target range.');
});

test('main-segment badge: the average of the reps, or the path of a progression', () => {
  const blocks = reps([0, 0, 0], [236, 238, 237]);
  assert.equal(mainSegmentBadge(blocks, false), 'Main segment 3:57 avg');
  assert.equal(mainSegmentBadge([block({ stepIndex: 1, kind: 'warmup', oneSided: true })], false), null);
  assert.equal(mainSegmentBadge(progressionRun(), true), 'Main segment 3:49 → 3:34');
});

// Ofir's run of 2026-10-19: warm-up 20 min, four 4 km segments at 3:50, 3:45, 3:40, 3:35, cool-down 5 km easy run in part.
function progressionRun(): StepBlock[] {
  const targets = [230, 225, 220, 215];
  const actual = [229, 224, 219, 214];
  return [
    block({ stepIndex: 0, kind: 'warmup', oneSided: true, plannedDistanceKm: null, plannedTimeSeconds: 1200, targetFast: 264, targetSlow: 300, status: 'in_range', actualPaceSeconds: 285 }),
    ...targets.map((target, i) => block({
      stepIndex: i + 1, repNumber: i + 1, workLabel: 'segment', plannedDistanceKm: 4, actualDistanceKm: 4, actualTimeSeconds: actual[i] * 4,
      targetFast: target, targetSlow: target, actualPaceSeconds: actual[i],
    })),
    block({ stepIndex: 5, kind: 'cooldown', oneSided: true, plannedDistanceKm: 5, actualDistanceKm: 1.9, targetFast: 264, targetSlow: 300, actualPaceSeconds: 292, partial: true, completionShare: 0.38 }),
  ];
}

test('progression: targets faster step by step give the progression count', () => {
  const blocks = progressionRun();
  assert.equal(isProgressionRun(blocks), true);
  assert.equal(isProgressionRun(reps([0, 0, 0], [236, 238, 237])), false);
  assert.equal(isProgressionRun(reps([0, 0, 0], [236, 238, 237]), true), true);
  const pillars = buildReviewPillars({ paceScore: 100, completionScore: 100 } as never, blocks, true);
  assert.deepEqual(pillars.progression, { done: 4, total: 4 });
  assert.equal(buildReviewSentence(blocks, pillars, { plannedKm: 25.5, actualKm: 21.8 }), '4 of 4 segments in range, each faster than the one before.');
});

test('the score card shows pace accuracy and completion only, and says so (2026-11-22)', () => {
  const card = readFileSync(new URL('../components/workouts/review/ReviewSummaryCard.tsx', import.meta.url), 'utf8');
  const code = card.split(/\r?\n/).filter((line) => !line.trimStart().startsWith('//')).join('\n');
  assert.doesNotMatch(code, /Consistency|consistency/);
  assert.match(card, /label=\{t\('Pace accuracy'\)\}/);
  assert.match(card, /label=\{t\('Completion'\)\}/);
  assert.match(card, /pace accuracy 62\.5% and completion 37\.5%/);
  // A steady build is not judged: no "high consistency" finding.
  const insights = buildInsights({ blocks: reps([0, 0, 0], [237, 237, 237]), pillars: { pace: 100, completion: 100 } });
  assert.ok(!insights.good.some((insight) => (insight.id as string) === 'high_consistency'));
});

test('"volume in full" also needs the distance', () => {
  const blocks = reps([0, 0, 0], [236, 238, 237]);
  const pillars = { pace: 100, completion: 100 };
  assert.equal(buildReviewSentence(blocks, pillars, { plannedKm: 12, actualKm: 9 }), '3 of 3 reps in the target range.');
  assert.equal(buildReviewSentence(blocks, pillars, { plannedKm: 12, actualKm: 12.1 }), '3 of 3 reps in the target range. The volume was completed in full.');
});

test('planned duration: timed steps plus distance at the target pace, approximate', () => {
  const estimate = estimatePlannedSeconds(progressionRun());
  // 1200 + 4 × (920 + 900 + 880 + 860) / 4 ... = 1200 + 3560 + 5 × 282
  assert.deepEqual(estimate, { seconds: 1200 + 3560 + 1410, approximate: true });
  assert.equal(estimatePlannedSeconds([block({ stepIndex: 1, targetUnit: null, targetFast: null, targetSlow: null })]), null);
  assert.deepEqual(estimatePlannedSeconds([block({ stepIndex: 1, plannedDistanceKm: null, plannedTimeSeconds: 600 })]), { seconds: 600, approximate: false });
});

test('insights: fast start, fade, reps in range; at most two per side', () => {
  const blocks = reps([-3, 0, 0, 0, 4], [232, 236, 238, 237, 244]);
  const insights = buildInsights({ blocks, pillars: { pace: 95, completion: 100 }, plannedKm: 12.6, actualKm: 12.7 });
  assert.deepEqual(insights.improve.map((i) => i.id), ['fast_start', 'fade']);
  assert.deepEqual(insights.good.map((i) => i.id), ['reps_in_range', 'full_completion']);
  assert.equal(insights.good[0].title, '3/5 reps');
  assert.equal(insights.good[0].text, 'were inside the target range.');
});

test('insights never invent a finding on a clean run', () => {
  const blocks = reps([0, 0, 0], [238, 237, 236]);
  const insights = buildInsights({ blocks, pillars: { pace: 100, completion: 100 } });
  assert.equal(insights.improve.length, 0);
  assert.deepEqual(insights.good.map((i) => i.id), ['negative_split', 'reps_in_range']);
});

test('segment kms: full kms from the segment start, then the remainder', () => {
  // 4:00/km steady, one sample every 10 m.
  const points = Array.from({ length: 501 }, (_, i) => ({ t: i * 2.4, d: i * 10, hr: 150 }));
  const kms = splitSegmentKms(points, { startMeters: 500, endMeters: 3200 });
  assert.deepEqual(kms.map((k) => k.distanceMeters), [1000, 1000, 700]);
  assert.ok(Math.abs(kms[0].paceSeconds - 240) < 0.01);
  assert.equal(kms[2].avgHr, 150);
});

test('fastest km names the step it mostly fell in', () => {
  const splits = [
    { km: 1, distanceMeters: 1000, timeSeconds: 300, paceSecondsPerKm: 300 },
    { km: 2, distanceMeters: 1000, timeSeconds: 232, paceSecondsPerKm: 232, avgHr: 171.4 },
    { km: 3, distanceMeters: 400, timeSeconds: 80, paceSecondsPerKm: 200 },
  ];
  const spans = [
    { stepIndex: 0, startMeters: 0, endMeters: 1200 },
    { stepIndex: 1, startMeters: 1200, endMeters: 2400 },
  ] as PlanStepSpan[];
  assert.deepEqual(findFastestKm(splits, spans), { km: 2, timeSeconds: 232, paceSeconds: 232, avgHr: 171, elevationGainMeters: null, stepIndex: 1, startMeters: 1000, endMeters: 2000 });
});

// Reps and recoveries of 400 m each, one point every 10 m (2 s); each recovery ends on its own HR.
function recoveryRun(recoveryEndHr: number[], lastRepRun = true) {
  const blocks: StepBlock[] = [];
  const spans: PlanStepSpan[] = [];
  const hrAt: number[] = [];
  recoveryEndHr.forEach((hr, i) => {
    const rep = i * 2;
    blocks.push(block({ stepIndex: rep, repNumber: i + 1 }), block({ stepIndex: rep + 1, kind: 'recovery', targetUnit: null, deviation: null, status: 'none' }));
    spans.push({ stepIndex: rep, startMeters: rep * 400, endMeters: rep * 400 + 400 }, { stepIndex: rep + 1, startMeters: rep * 400 + 400, endMeters: rep * 400 + 800 });
    for (let k = 0; k < 40; k += 1) hrAt.push(170);
    for (let k = 0; k < 40; k += 1) hrAt.push(hr);
  });
  const last = recoveryEndHr.length * 2;
  blocks.push(block({ stepIndex: last, repNumber: recoveryEndHr.length + 1, ...(lastRepRun ? {} : { status: 'not_run' as const, deviation: null }) }));
  spans.push({ stepIndex: last, startMeters: last * 400, endMeters: last * 400 + 400 });
  for (let k = 0; k <= 40; k += 1) hrAt.push(170);
  const points = hrAt.map((hr, i) => ({ t: i * 2, d: i * 10, hr }));
  return { blocks, spans, points };
}

test('recovery: the last recovery before a rep vs the first, 15 beats or more is short', () => {
  const pillars = { pace: 100, completion: 100 };
  const poor = buildInsights({ ...recoveryRun([124, 128, 145]), pillars });
  assert.deepEqual(poor.improve.map((i) => i.id), ['poor_recovery']);
  assert.equal(poor.improve[0].text, 'the heart rate ended the last recovery at 148, 18 beats above the first.');

  // 11 beats: not a short recovery (the old rule warned at 10, on the highest of all recoveries).
  const fine = buildInsights({ ...recoveryRun([124, 140, 135]), pillars });
  assert.ok(!fine.improve.some((i) => i.id === 'poor_recovery'));
  assert.ok(fine.good.some((i) => i.id === 'good_recovery'));
});

test('recovery: a last recovery not followed by a rep is left out', () => {
  const pillars = { pace: 100, completion: 100 };
  // The last rep was not run, so the third recovery (157, cut short) does not count.
  const insights = buildInsights({ ...recoveryRun([124, 130, 157], false), pillars });
  assert.ok(!insights.improve.some((i) => i.id === 'poor_recovery'));
});

test('zones, Z4+ time and default selection', () => {
  const zones = [{ zone: 1, lowBpm: null, highBpm: 130 }, { zone: 2, lowBpm: 131, highBpm: 150 }, { zone: 5, lowBpm: 180, highBpm: null }];
  assert.equal(zoneOfHr(186, zones), 5);
  assert.equal(zoneOfHr(140, zones), 2);
  assert.equal(zoneOfHr(100, zones), 1);
  assert.deepEqual(hardZoneTime([60, 60, 80, 600, 200]), { seconds: 800, percent: 80 });
  assert.equal(defaultSelectedStep(reps([-3, 0, 6], [232, 236, 246])), 5);
});

test('segment kms come from the watch km laps when the step has them, as Garmin shows them', () => {
  const lap = (lapIndex: number, distanceKm: number, timeSeconds: number, avgPace: string, avgHr = 150) =>
    ({ lapIndex, distanceKm, time: '', timeSeconds, avgHr, avgPace, workoutStepIndex: 0, lapTrigger: 'distance', intensity: 'active' });
  // Yuval's LSD km 6: the watch lap is 6:06 although the km had a 185 s stop in it; a 10 m session-end lap is dropped.
  const kms = lapSegmentKms([lap(0, 1, 396, '6:36'), lap(1, 1, 366, '6:06', 148), lap(2, 0.45, 171, '6:20'), lap(3, 0.01, 2, '3:20')]);
  assert.deepEqual(kms?.map((k) => [k.index, k.distanceMeters, k.timeSeconds, k.paceSeconds, k.avgHr]), [
    [1, 1000, 396, 396, 150],
    [2, 1000, 366, 366, 148],
    [3, 450, 171, 380, 150],
  ]);
  // Not km laps (manual 2 km laps, or one lap for the whole step): null, so the stream's km are used.
  assert.equal(lapSegmentKms([lap(0, 2, 600, '5:00'), lap(1, 2, 600, '5:00')]), null);
  assert.equal(lapSegmentKms([lap(0, 20, 7443, '6:12')]), null);
  assert.equal(lapSegmentKms(undefined), null);
});

test('the coach run page has no automatic recommendation card (removed 2026-12-09)', () => {
  const layout = readFileSync(new URL('../components/workouts/review/WorkoutReviewLayout.tsx', import.meta.url), 'utf8');
  const cards = readFileSync(new URL('../components/workouts/review/ReviewCards.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(layout + cards, /CoachRecommendationCard|Automatic suggestion|Recommendation for the athlete/);
});

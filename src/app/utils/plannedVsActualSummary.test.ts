import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutComplianceStepDto, WorkoutStepGroupDto } from '../api/contracts';
import {
  blockWeights,
  buildStepBlocks,
  deviationDirection,
  deviationShare,
  formatSignedSeconds,
  maxAbsDeviation,
  relativeWidths,
  resolveStepStatus,
  summarizeRepPace,
  summarizeReps,
  visibleRepLabels,
} from './plannedVsActualSummary.ts';

function group(stepIndex: number, intensity: string, over: Partial<WorkoutStepGroupDto> = {}): WorkoutStepGroupDto {
  return {
    stepIndex,
    intensity,
    durationType: 'distance',
    plannedDistanceKm: 1,
    plannedTimeSeconds: 0,
    plannedNotes: '',
    hasActualData: true,
    hasReliableMapping: true,
    actualSummary: { lapCount: 1, distanceKm: 1, timeSeconds: 260, time: '', avgPace: '', avgHr: 160 },
    plannedPace: 255,
    plannedPaceMin: 250,
    plannedPaceMax: 260,
    actualPace: 260,
    plannedPaceCandidates: [],
    actualLaps: [],
    ...over,
  } as unknown as WorkoutStepGroupDto;
}

function step(stepIndex: number, over: Partial<WorkoutComplianceStepDto> = {}): WorkoutComplianceStepDto {
  return { stepIndex, targetType: 'pace', targetLow: 250, targetHigh: 260, tolerance: 5, result: 'in_range', ...over };
}

const noPace = { plannedPace: 0, plannedPaceMin: 0, plannedPaceMax: 0 };

test('in range comes from the backend result, slight vs big from paceScore or tolerance', () => {
  const g = group(0, 'active');
  assert.equal(resolveStepStatus(g, step(0)), 'in_range');
  assert.equal(resolveStepStatus(g, step(0, { result: 'slow', paceScore: 0.5, deviationSeconds: 4 })), 'slight');
  assert.equal(resolveStepStatus(g, step(0, { result: 'slow', paceScore: 0, deviationSeconds: 14 })), 'big');
  // No paceScore: the step's own tolerance decides.
  assert.equal(resolveStepStatus(g, step(0, { result: 'fast', deviationSeconds: -4 })), 'slight');
  assert.equal(resolveStepStatus(g, step(0, { result: 'fast', deviationSeconds: -9 })), 'big');
  // Neither: never "big" without evidence.
  assert.equal(resolveStepStatus(g, step(0, { result: 'slow', tolerance: null, deviationSeconds: null })), 'slight');
});

test('steps without a target or without recorded data are not judged', () => {
  assert.equal(resolveStepStatus(group(0, 'active'), step(0, { result: 'no_target', targetType: 'none' })), 'none');
  assert.equal(resolveStepStatus(group(0, 'active'), step(0, { result: 'completion_only', hit: true })), 'in_range');
  assert.equal(resolveStepStatus(group(0, 'active'), step(0, { result: 'completion_only', hit: false })), 'slight');
  assert.equal(resolveStepStatus(group(0, 'active', { hasActualData: false }), step(0)), 'not_run');
  assert.equal(resolveStepStatus(group(0, 'active'), step(0, { result: 'missed' })), 'not_run');
  assert.equal(resolveStepStatus(group(0, 'active', { hasReliableMapping: false }), step(0)), 'not_run');
});

test('an easy step run slower than its range is in range (one-sided)', () => {
  assert.equal(resolveStepStatus(group(0, 'active'), step(0, { oneSided: true, result: 'slow', deviationSeconds: 30 })), 'in_range');
});

test('without compliance steps the client comparison is the fallback and never says big', () => {
  const g = group(0, 'active');
  assert.equal(resolveStepStatus(g, undefined, { actualPaceSeconds: 255, range: { fastestSeconds: 250, slowestSeconds: 260 } }), 'in_range');
  assert.equal(resolveStepStatus(g, undefined, { actualPaceSeconds: 300, range: { fastestSeconds: 250, slowestSeconds: 260 } }), 'slight');
  assert.equal(resolveStepStatus(g, undefined, { actualPaceSeconds: 300, range: null }), 'none');
});

test('relativeWidths sums to 100 and keeps thin steps visible', () => {
  const widths = relativeWidths([1, 0.05, 1, 0.05, 1, 0.05, 1]);
  assert.ok(Math.abs(widths.reduce((a, b) => a + b, 0) - 100) < 0.2);
  assert.ok(widths.every((w) => w >= 2.49));
  assert.ok(widths[0] > widths[1]);
  assert.deepEqual(relativeWidths([]), []);
  assert.deepEqual(relativeWidths([0, 0]), [50, 50]);
});

test('block weights use distance, else time, else a mix converted by pace', () => {
  const full = { plannedDistanceKm: 1, plannedTimeSeconds: 300, actualDistanceKm: null, actualTimeSeconds: null };
  assert.deepEqual(blockWeights([full, { ...full, plannedDistanceKm: 2 }]), [1, 2]);
  const timeOnly = { plannedDistanceKm: null, plannedTimeSeconds: 90, actualDistanceKm: null, actualTimeSeconds: null };
  assert.deepEqual(blockWeights([timeOnly, { ...timeOnly, plannedTimeSeconds: 180 }]), [90, 180]);
  // Every step has a time here, so time is the basis.
  assert.deepEqual(blockWeights([full, timeOnly]), [300, 90]);
  const distanceOnly = { plannedDistanceKm: 1, plannedTimeSeconds: null, actualDistanceKm: null, actualTimeSeconds: null };
  const both = { plannedDistanceKm: 2, plannedTimeSeconds: 600, actualDistanceKm: null, actualTimeSeconds: null };
  const mixed = blockWeights([distanceOnly, both, timeOnly]);
  assert.deepEqual(mixed, [1, 2, 90 / 300]);
});

test('blocks: rep numbers, kinds, statuses, deviation and widths', () => {
  const groups = [
    group(0, 'warmup', { ...noPace, plannedDistanceKm: 2 }),
    group(1, 'active'),
    group(2, 'recovery', { ...noPace, plannedDistanceKm: 0.2 }),
    group(3, 'active', { actualPace: 275, actualSummary: { lapCount: 1, distanceKm: 1, timeSeconds: 275, time: '', avgPace: '', avgHr: 170 } }),
    group(4, 'active', { hasActualData: false }),
  ];
  const steps = new Map<number, WorkoutComplianceStepDto>([
    [1, step(1)],
    [3, step(3, { result: 'slow', paceScore: 0, deviationSeconds: 15 })],
  ]);
  const blocks = buildStepBlocks(groups, steps);
  assert.deepEqual(blocks.map((b) => b.kind), ['warmup', 'work', 'recovery', 'work', 'work']);
  assert.deepEqual(blocks.map((b) => b.repNumber), [null, 1, null, 2, 3]);
  assert.deepEqual(blocks.map((b) => b.status), ['none', 'in_range', 'none', 'big', 'not_run']);
  assert.equal(blocks[1].deviation, 0);
  assert.equal(blocks[3].deviation, 15);
  assert.equal(blocks[4].deviation, null);
  assert.ok(Math.abs(blocks.reduce((sum, b) => sum + b.widthPercent, 0) - 100) < 0.2);

  assert.deepEqual(summarizeReps(blocks), { total: 3, judged: 3, inRange: 1 });

  const pace = summarizeRepPace(blocks);
  assert.equal(Math.round(pace.actualSeconds ?? 0), 268);
  assert.equal(pace.targetFast, 250);
  assert.equal(pace.targetSlow, 260);
});

test('a workout without pace targets still gets blocks and no rep judgement', () => {
  const plain = [group(0, 'active', noPace), group(1, 'active', noPace)];
  const blocks = buildStepBlocks(plain, new Map());
  assert.deepEqual(blocks.map((b) => b.status), ['none', 'none']);
  assert.equal(blocks[0].targetUnit, null);
  assert.deepEqual(summarizeReps(blocks), { total: 2, judged: 0, inRange: 0 });
  assert.equal(summarizeRepPace(blocks).targetFast, null);
});

test('rep labels thin out when the narrowest block is small', () => {
  assert.deepEqual(visibleRepLabels(4, 60, 34), [true, true, true, true]);
  assert.deepEqual(visibleRepLabels(5, 20, 34), [true, false, true, false, true]);
  assert.deepEqual(visibleRepLabels(0, 50, 34), []);
});

test('deviation helpers: sign, direction (fast right, slow left) and bar share', () => {
  assert.equal(formatSignedSeconds(8), '+8');
  assert.equal(formatSignedSeconds(-12.4), '−12');
  assert.equal(formatSignedSeconds(0), '');
  assert.equal(formatSignedSeconds(null), '');
  assert.equal(deviationDirection(-3), 'fast');
  assert.equal(deviationDirection(3), 'slow');
  assert.equal(deviationDirection(0), 'in');
  assert.equal(deviationDirection(undefined), null);
  assert.equal(deviationShare(0, 20), 0);
  assert.equal(deviationShare(40, 20), 1);
  assert.ok(deviationShare(1, 100) >= 0.12);
  assert.equal(maxAbsDeviation([{ deviation: 4 }, { deviation: -25 }, { deviation: null }]), 25);
  assert.equal(maxAbsDeviation([{ deviation: 2 }]), 10);
});

test('a step the server called missed but that has data is done in part, not "not done"', () => {
  const cooldown = group(3, 'cooldown', {
    plannedDistanceKm: 5,
    actualSummary: { lapCount: 1, distanceKm: 1.9, timeSeconds: 555, time: '', avgPace: '', avgHr: 141 } as never,
  });
  const steps = new Map([[3, { stepIndex: 3, result: 'missed', missed: true } as never]]);
  const [block] = buildStepBlocks([cooldown], steps);
  assert.notEqual(block.status, 'not_run');
  assert.equal(block.partial, true);
  assert.equal(Math.round((block.completionShare ?? 0) * 100), 38);
  const empty = group(4, 'cooldown', { hasActualData: false, actualSummary: null as never });
  const [none] = buildStepBlocks([empty], new Map([[4, { stepIndex: 4, result: 'missed' } as never]]));
  assert.equal(none.status, 'not_run');
  assert.equal(none.partial, false);
});

test('a step the watch only touched (under 10 m and 10 s) is not run: no pace from a few metres (owner 2026-11-17)', () => {
  // Stop pressed right after the main part: the cool-down got 4 m in 3.6 s, a 14:53 pace with no km.
  const sliver = group(9, 'cooldown', {
    plannedDistanceKm: 0, plannedTimeSeconds: 900, actualPace: 893,
    actualSummary: { lapCount: 1, distanceKm: 0, timeSeconds: 3.6, time: '', avgPace: '', avgHr: 130 } as never,
  });
  const [block] = buildStepBlocks([sliver], new Map());
  assert.equal(block.status, 'not_run');
  assert.equal(block.actualPaceSeconds, null);
  assert.equal(block.actualDistanceKm, null);
  assert.equal(block.avgHr, null);
  // A short real step stays: 30 s on the spot (no distance) or 20 m are run.
  const still = group(9, 'cooldown', { actualPace: 0, actualSummary: { lapCount: 1, distanceKm: 0, timeSeconds: 30, time: '', avgPace: '', avgHr: 120 } as never });
  assert.notEqual(buildStepBlocks([still], new Map())[0].status, 'not_run');
});

test('a step cut short with the lap button is marked endedByLap; a full step or one without a manual lap is not', () => {
  const lap = (lapIndex: number, lapTrigger: string) => ({ lapIndex, lapTrigger }) as never;
  const timed = { durationType: 'time', plannedDistanceKm: 0, plannedTimeSeconds: 480 };
  const short = { lapCount: 1, distanceKm: 0.1, timeSeconds: 85, time: '', avgPace: '', avgHr: 87 } as never;
  const [skipped] = buildStepBlocks([group(0, 'active', { ...timed, actualSummary: short, actualLaps: [lap(0, 'Manual')] })], new Map());
  assert.equal(skipped.partial, true);
  assert.equal(skipped.endedByLap, true);
  // Only the last lap counts: an early manual lap followed by a timed one is a full step.
  const full = { lapCount: 2, distanceKm: 1.3, timeSeconds: 480, time: '', avgPace: '', avgHr: 150 } as never;
  const [done] = buildStepBlocks([group(0, 'active', { ...timed, actualSummary: full, actualLaps: [lap(1, 'Time'), lap(0, 'Manual')] })], new Map());
  assert.equal(done.endedByLap, false);
  const [stopped] = buildStepBlocks([group(0, 'active', { ...timed, actualSummary: short, actualLaps: [lap(0, 'SessionEnd')] })], new Map());
  assert.equal(stopped.partial, true);
  assert.equal(stopped.endedByLap, false);
});

test('work steps with different targets are segments, a repeat keeps reps', () => {
  const segments = buildStepBlocks([group(1, 'active', { plannedPaceMin: 230, plannedPaceMax: 230 }), group(2, 'active', { plannedPaceMin: 225, plannedPaceMax: 225 })], new Map());
  assert.deepEqual(segments.map((block) => block.workLabel), ['segment', 'segment']);
  const repeat = buildStepBlocks([group(1, 'active'), group(2, 'active')], new Map());
  assert.deepEqual(repeat.map((block) => block.workLabel), ['rep', 'rep']);
});

test('pace scale spans targets and paces run on round ticks, faster is taller', async () => {
  const { buildPaceScale, paceHeightPercent } = await import('./plannedVsActualSummary.ts');
  const block = (o: Record<string, unknown>) => ({ targetUnit: 'pace', targetFast: null, targetSlow: null, actualPaceSeconds: null, status: 'in_range', ...o }) as never;
  const scale = buildPaceScale([
    block({ targetFast: 240, targetSlow: 250, actualPaceSeconds: 236 }),
    block({ targetFast: 320, targetSlow: 350, actualPaceSeconds: 335 }),
    block({ targetUnit: null, actualPaceSeconds: 480 }), // a walk recovery does not stretch the axis
  ]);
  assert.ok(scale);
  assert.equal(scale.fast, 210);
  assert.equal(scale.slow, 360);
  assert.deepEqual(scale.ticks, [210, 240, 270, 300, 330, 360]);
  assert.ok(paceHeightPercent(scale, 236) > paceHeightPercent(scale, 250));
  assert.equal(paceHeightPercent(scale, 480), 4);
  assert.equal(buildPaceScale([block({ targetUnit: 'hr', status: 'not_run' })]), null);
});

test('a float recovery (1m@medium) carries its feel, a plain recovery none (Aviv FRTK, 2026-11-02)', () => {
  const [run, float, rest] = buildStepBlocks([
    group(0, 'active'),
    group(1, 'recovery', { plannedNotes: 'medium' }),
    group(2, 'recovery'),
  ], new Map());
  assert.equal(run.floatFeel, null);
  assert.equal(float.floatFeel, 'Medium');
  assert.equal(rest.floatFeel, null);
});

test('a recovery that stands still is a rest, any other a recovery; work has neither (segments filter, 2026-11-02)', () => {
  const [run, recover, rest] = buildStepBlocks([
    group(0, 'active'),
    group(1, 'recovery'),
    group(2, 'rest'),
  ], new Map());
  assert.equal(run.restKind, null);
  assert.equal(recover.restKind, 'recover');
  assert.equal(rest.restKind, 'rest');
});

test('a recovery run to a pace is a float named by its pace; an easy jog stays a recovery (2026-11-02)', () => {
  const [anchored, typed, jog] = buildStepBlocks([
    group(0, 'recovery', { plannedNotes: 'vdot_marathon' }),
    group(1, 'recovery', { plannedNotes: '4:30' }),
    group(2, 'recovery', { plannedNotes: 'easy' }),
  ], new Map());
  assert.equal(anchored.floatFeel, 'M');
  assert.equal(typed.floatFeel, '4:30');
  assert.equal(jog.floatFeel, null);
});

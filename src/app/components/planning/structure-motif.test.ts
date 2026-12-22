import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { buildStructureSegments } from './builder-structure.ts';
import { MOTIF_MIN_REPEATS, buildStructureChapters, compactExtent, describeRests, describeSet, isStrideRepetition, planFocus } from './structure-motif.ts';

function step(partial: Partial<WorkoutStep>): WorkoutStep {
  return {
    stepKey: partial.stepKey ?? `k-${Math.random().toString(36).slice(2)}`,
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'time',
    durationValue: 60,
    durationUnit: 'seconds',
    plannedNotes: '',
    repeatCount: null,
    children: [],
    ...partial,
  };
}

// Aviv's "Fartlek 30Min": 48 executed steps that used to draw as a comb.
const fartlek: WorkoutStep[] = [
  step({ stepKey: 'wu', stepType: 'warmup', durationValue: 20, durationUnit: 'minutes', plannedNotes: '5:50' }),
  step({ stepKey: 'strides', stepType: 'repeat', repeatCount: 2, children: [
    step({ stepKey: 's-on', durationValue: 27, plannedNotes: 'fast' }),
    step({ stepKey: 's-off', stepType: 'recover', durationValue: 35 }),
  ] }),
  step({ stepKey: 'main', stepType: 'repeat', repeatCount: 10, children: [
    step({ stepKey: 'a', durationValue: 120, plannedNotes: '4:40' }),
    step({ stepKey: 'b', durationValue: 60, plannedNotes: '4:50' }),
    step({ stepKey: 'c', durationValue: 60, plannedNotes: '4:20 /km' }),
    step({ stepKey: 'd', durationValue: 60, plannedNotes: '5:10' }),
  ] }),
  step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 20, durationUnit: 'minutes' }),
];

test('compact lengths and the main-set formula', () => {
  const [a] = buildStructureSegments([step({ durationValue: 120 })]);
  const [b] = buildStructureSegments([step({ durationValue: 45 })]);
  const [c] = buildStructureSegments([step({ durationValue: 90 })]);
  const [d] = buildStructureSegments([step({ durationKind: 'distance', durationValue: 400, durationUnit: 'meters' })]);
  assert.deepEqual([compactExtent(a), compactExtent(b), compactExtent(c)], ['2m', '45s', '90s']);
  assert.match(compactExtent(d), /^400 /);
  assert.equal(describeSet([a], 6), '6 × 2m');
  assert.equal(describeSet([a, c], 5), '5 × (2m + 90s)');
});

// 2026-12-22 (owner): the main part's title read "10 × 1.00 ק"מ" over a line reading "1 ק"מ". The set's length reads
// like the step lines: "1 km", "1.2 km", "800 m" — never "1.00" or "1.20".
test('a set title writes its kilometres like the step lines, without trailing zeros', () => {
  const [km1] = buildStructureSegments([step({ durationKind: 'distance', durationValue: 1, durationUnit: 'km' })]);
  const [km12] = buildStructureSegments([step({ durationKind: 'distance', durationValue: 1.2, durationUnit: 'km' })]);
  const [m800] = buildStructureSegments([step({ durationKind: 'distance', durationValue: 0.8, durationUnit: 'km' })]);
  const [m1600] = buildStructureSegments([step({ durationKind: 'distance', durationValue: 1600, durationUnit: 'meters' })]);
  assert.equal(describeSet([km1], 10), '10 × 1 km');
  assert.equal(describeSet([km12, m800], 8), '8 × (1.2 km + 800 m)');
  assert.equal(describeSet([m1600], 4), '4 × 1.6 km');
});

test('every chapter gets a name and a length; the longest set is the main set and warm-up / cool-down are slivers', () => {
  const chapters = buildStructureChapters(buildStructureSegments(fartlek));
  assert.equal(chapters.length, 4);
  assert.deepEqual(chapters.map((chapter) => chapter.main), [false, false, true, false]);
  assert.deepEqual(chapters.map((chapter) => chapter.strip), [true, false, false, true]);
  assert.deepEqual([chapters[2].label, chapters[2].detail], ['10 × (2m + 1m + 1m + 1m)', '']);
  assert.equal(chapters[2].weight, 3000);
  assert.deepEqual([chapters[0].label, chapters[0].detail], ['Warmup', '20m']);
  // A set with rests: the running steps as the formula, the rests on the second line.
  assert.deepEqual([chapters[1].label, chapters[1].detail], ['2 × 27s strides', 'Rests 35s']);
  assert.deepEqual([chapters[3].label, chapters[3].detail], ['Cooldown', '20m']);
  assert.ok(MOTIF_MIN_REPEATS === 2);
});

test('a long run without a set: its longest running step is the main chapter', () => {
  const chapters = buildStructureChapters(buildStructureSegments([
    step({ stepKey: 'wu', stepType: 'warmup', durationValue: 10, durationUnit: 'minutes' }),
    step({ stepKey: 'run', durationKind: 'distance', durationValue: 16, durationUnit: 'km' }),
    step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes' }),
  ]));
  assert.deepEqual(chapters.map((chapter) => chapter.main), [false, true, false]);
  assert.equal(chapters[1].label, 'Run');
});

// Regression 2026-11-11: a fartlek written step by step (no repeat block) drew a chapter per step on Home,
// "ה.ר.ה.ר…" under the blocks and a 30-name list below them.
test('a fartlek without a set: the runs and floats between warm-up and cool-down are one main chapter', () => {
  const alternation = Array.from({ length: 8 }, (_, index) => [
    step({ stepKey: `on-${index}`, durationKind: 'distance', durationValue: 1000, durationUnit: 'meters', plannedNotes: '3:50' }),
    step({ stepKey: `off-${index}`, stepType: 'recover', durationKind: 'distance', durationValue: 800, durationUnit: 'meters', plannedNotes: '4:30' }),
  ]).flat();
  const chapters = buildStructureChapters(buildStructureSegments([
    step({ stepKey: 'wu', stepType: 'warmup', durationValue: 20, durationUnit: 'minutes' }),
    step({ stepKey: 'strides', stepType: 'repeat', repeatCount: 4, children: [
      step({ stepKey: 's-on', durationKind: 'distance', durationValue: 100, durationUnit: 'meters', plannedNotes: 'fast' }),
      step({ stepKey: 's-off', stepType: 'recover', durationValue: 60 }),
    ] }),
    step({ stepKey: 'a', durationKind: 'distance', durationValue: 1000, durationUnit: 'meters', plannedNotes: '3:45' }),
    ...alternation,
    step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes' }),
  ]));
  assert.deepEqual(chapters.map((chapter) => chapter.label), ['Warmup', '4 × 100 m strides', 'Main part · 9 segments', 'Cooldown']);
  assert.deepEqual(chapters.map((chapter) => chapter.main), [false, false, true, false]);
});

test('a rest before the first run stays outside the main chapter; the float after the last run closes it', () => {
  const chapters = buildStructureChapters(buildStructureSegments([
    step({ stepKey: 'wu', stepType: 'warmup', durationValue: 10, durationUnit: 'minutes' }),
    step({ stepKey: 'r0', stepType: 'recover', durationValue: 60 }),
    step({ stepKey: 'a', durationValue: 300, plannedNotes: '4:00' }),
    step({ stepKey: 'r1', stepType: 'recover', durationValue: 60 }),
    step({ stepKey: 'b', durationValue: 300, plannedNotes: '3:55' }),
    step({ stepKey: 'r2', stepType: 'recover', durationValue: 60 }),
    step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes' }),
  ]));
  assert.equal(chapters.length, 4);
  assert.deepEqual(chapters.map((chapter) => chapter.main), [false, false, true, false]);
  // The rests between the runs neither count nor hide that each run is faster.
  assert.equal(chapters[2].label, 'Progression · 2 segments');
});

// ofirbnaim's 21.10 workout: warm-up, strides, a 2 × 1 km opener, the main set, a steady 10′ and a cool-down.
const intervals: WorkoutStep[] = [
  step({ stepKey: 'wu', stepType: 'warmup', durationValue: 20, durationUnit: 'minutes', plannedNotes: '4:24' }),
  step({ stepKey: 'st', stepType: 'repeat', repeatCount: 2, children: [
    step({ stepKey: 'f', durationKind: 'distance', durationValue: 100, durationUnit: 'meters', plannedNotes: 'fast' }),
    step({ stepKey: 'e', stepType: 'recover', durationKind: 'distance', durationValue: 100, durationUnit: 'meters' }),
  ] }),
  step({ stepKey: 'op', stepType: 'repeat', repeatCount: 2, children: [
    step({ stepKey: 'k', durationKind: 'distance', durationValue: 1, durationUnit: 'km', plannedNotes: '3:31' }),
    step({ stepKey: 'kr', stepType: 'recover', durationValue: 60 }),
  ] }),
  step({ stepKey: 'easy', durationValue: 2, durationUnit: 'minutes' }),
  step({ stepKey: 'main', stepType: 'repeat', repeatCount: 4, children: [
    step({ stepKey: 'a', durationKind: 'distance', durationValue: 400, durationUnit: 'meters', plannedNotes: '3:05' }),
    step({ stepKey: 'ar', stepType: 'recover', durationValue: 60 }),
    step({ stepKey: 'b', durationKind: 'distance', durationValue: 1, durationUnit: 'km', plannedNotes: '3:21' }),
    step({ stepKey: 'br', stepType: 'recover', durationValue: 60 }),
    step({ stepKey: 'c', durationKind: 'distance', durationValue: 400, durationUnit: 'meters', plannedNotes: '2:50' }),
    step({ stepKey: 'cr', stepType: 'recover', durationValue: 4, durationUnit: 'minutes' }),
  ] }),
  step({ stepKey: 'steady', durationValue: 10, durationUnit: 'minutes', plannedNotes: '3:50' }),
  step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 15, durationUnit: 'minutes' }),
];

test('main-set focus: work steps in the label, rests on their own line, at least 60% of the width', () => {
  const chapters = buildStructureChapters(buildStructureSegments(intervals));
  const main = chapters.find((chapter) => chapter.main);
  assert.ok(main);
  if (!main) return;
  assert.equal(main.key, 'main');
  assert.match(main.label, /^4 × \(400 .+ · 1.* · 400 .+\)$/);
  assert.doesNotMatch(main.label, /\+/);
  assert.match(main.detail, / 1m · 1m · 4m$/);
  assert.deepEqual(chapters.map((chapter) => chapter.strip), [true, false, false, true, false, false, true], 'warm-up, the 2m easy jog and cool-down');
  const grows = chapters.filter((chapter) => !chapter.strip).map((chapter) => chapter.grow);
  assert.ok(main.grow / grows.reduce((total, grow) => total + grow, 0) >= 0.6 - 1e-9);
});

test('a set of 100 m or less is named strides, on the ruler and in the step list', async () => {
  const workout: WorkoutStep[] = [
    step({ stepKey: 'wu', stepType: 'warmup', durationValue: 15, durationUnit: 'minutes' }),
    step({ stepKey: 'main', stepType: 'repeat', repeatCount: 6, children: [
      step({ stepKey: 'on', durationKind: 'distance', durationValue: 1000, durationUnit: 'meters' }),
      step({ stepKey: 'off', stepType: 'recovery', durationValue: 90 }),
    ] }),
    step({ stepKey: 'st', stepType: 'repeat', repeatCount: 3, children: [
      step({ stepKey: 'fast', durationKind: 'distance', durationValue: 100, durationUnit: 'meters' }),
      step({ stepKey: 'walk', stepType: 'rest', durationValue: 30 }),
    ] }),
  ];
  const chapters = buildStructureChapters(buildStructureSegments(workout));
  assert.equal(chapters[2].main, false);
  assert.match(chapters[2].label, /^3 × 100 m strides$/);
  assert.match(chapters[1].label, /^6 × 1\s*km$/);
  assert.equal(chapters[1].detail, 'Rests 90s');
  assert.equal(isStrideRepetition([{ durationUnit: 'meters', durationValue: 101 }]), false);
  assert.equal(isStrideRepetition([{ durationUnit: 'km', durationValue: 0.1 }]), true);
  // Tamara 2026-11-30: 4 × (30s fast uphill + 3′ jog down) is the main set, not strides.
  assert.equal(isStrideRepetition([
    { stepType: 'run', durationUnit: 'seconds', durationValue: 30 },
    { stepType: 'recovery', durationUnit: 'minutes', durationValue: 3 },
  ]), false);
  assert.equal(isStrideRepetition([
    { stepType: 'run', durationUnit: 'seconds', durationValue: 20 },
    { stepType: 'recovery', durationUnit: 'seconds', durationValue: 60 },
  ]), true);
  assert.equal(isStrideRepetition([
    { stepType: 'run', durationUnit: 'meters', durationValue: 100 },
    { stepType: 'recovery', durationUnit: 'minutes', durationValue: 1 },
  ]), true);
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { buildStepChapters } = await server.ssrLoadModule('/src/app/components/planning/scheduled-step-rows.ts');
    const titles = buildStepChapters(workout).map((chapter: { title: string }) => chapter.title).slice(1);
    assert.match(titles[0], /^Main part · 6 × 1\s*km$/);
    assert.equal(titles[1], 'Strides');
  } finally {
    await server.close();
  }
});

test('an easy run longer than its strides keeps its length; a set without rests keeps the + formula', () => {
  const plan = planFocus([{ weight: 2400, main: false, bookend: false, easy: true }, { weight: 120, main: true, bookend: false, easy: false }]);
  assert.deepEqual(plan, [{ strip: false, grow: 2400 }, { strip: false, grow: 120 }]);
  const [a] = buildStructureSegments([step({ durationValue: 120 })]);
  assert.equal(describeRests([a]), '');
});

test('a float recovery (1m@medium) reads with its feel, never as a rest', () => {
  const work = step({ durationValue: 60, plannedNotes: 'fast', targetKind: 'effort_label', effortLabel: 'Fast' });
  const segments = buildStructureSegments([work, step({ stepType: 'recover', durationValue: 60, plannedNotes: 'medium', targetKind: 'effort_label', effortLabel: 'Medium' })]);
  assert.equal(describeRests(segments), '1m Medium');
  const rest = buildStructureSegments([work, step({ stepType: 'recover', durationValue: 60 })]);
  assert.match(describeRests(rest), /Rest/);
});

test('a progression without a set is one main chapter', () => {
  const paces = ['5:30', '5:15', '5:00', '4:45', '4:30', '4:15'];
  const workout: WorkoutStep[] = [
    step({ stepKey: 'wu', stepType: 'warmup', durationValue: 15, durationUnit: 'minutes' }),
    ...paces.map((pace, index) => step({ stepKey: `p${index}`, durationValue: 10, durationUnit: 'minutes', plannedNotes: pace })),
    step({ stepKey: 'cd', stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes' }),
  ];
  const chapters = buildStructureChapters(buildStructureSegments(workout));
  assert.equal(chapters.length, 3);
  const main = chapters[1];
  assert.equal(main.main, true);
  assert.equal(main.members.length, 6);
  assert.match(main.label, /^Progression · 6 segments$/);
  assert.match(main.detail, /^1:00:00 · 5:30 to 4:15$/);
});

test('the step list: the main part has pace deltas and a one-line distance and pace estimate', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { buildStepChapters, estimateMainPart } = await server.ssrLoadModule('/src/app/components/planning/scheduled-step-rows.ts');
    const resolved = (partial: Partial<WorkoutStep>, pace: number | null) => ({ ...step(partial), resolvedPaceSecondsPerKm: pace });
    const round = [
      resolved({ stepKey: 'a', durationValue: 120 }, 270),
      resolved({ stepKey: 'b', durationValue: 60 }, 290),
      resolved({ stepKey: 'c', durationValue: 60 }, 270),
      resolved({ stepKey: 'd', durationValue: 60 }, 290),
    ];
    const workout = [
      resolved({ stepKey: 'wu', stepType: 'warmup', durationValue: 15, durationUnit: 'minutes' }, 350),
      { ...resolved({ stepKey: 'main', stepType: 'repeat', repeatCount: 4 }, null), children: round },
      resolved({ stepKey: 'cd', stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes' }, 360),
    ];
    const main = buildStepChapters(workout).find((chapter: { main: boolean }) => chapter.main);
    assert.match(main.title, /^Main part · /);
    assert.deepEqual(main.items.map((item: { delta: string; faster: boolean }) => [item.delta, item.faster]), [['', false], ['+20s', false], ['−20s', true], ['+20s', false]]);
    assert.equal(main.estimate, '4.3 km, 4:38/km');
    assert.equal(estimateMainPart([resolved({ durationValue: 60 }, null)], 1), '', 'no estimate without a pace');
  } finally {
    await server.close();
  }
});

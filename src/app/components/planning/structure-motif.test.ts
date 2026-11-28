import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { buildStructureSegments } from './builder-structure.ts';
import { MOTIF_MIN_REPEATS, abbreviateChapter, buildStructureChapters, compactExtent, describeRests, describeSet, isStrideRepetition, layoutStructure, planFocus } from './structure-motif.ts';
import { describeSegment } from './segment-details.ts';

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

test('a set of two or more repetitions folds into one motif weighted by the whole set', () => {
  const items = layoutStructure(buildStructureSegments(fartlek));
  assert.deepEqual(items.map((item) => item.kind), ['step', 'motif', 'motif', 'step']);
  const motif = items[2];
  assert.equal(motif.kind, 'motif');
  if (motif.kind !== 'motif') return;
  assert.equal(motif.repeats, 10);
  assert.equal(motif.weight, 3000);
  assert.equal(motif.steps.length, 4);
  assert.ok(motif.steps.every((entry) => entry.segment.folded));
  // Faster is taller: 4:20 full height, 5:10 the floor, the others in between.
  assert.deepEqual(motif.steps.map((entry) => entry.heightPercent), [78, 67, 100, 45]);
  assert.ok(MOTIF_MIN_REPEATS === 2);
});

test('a motif keeps intensity heights when its steps have no comparable paces', () => {
  const items = layoutStructure(buildStructureSegments([
    step({ stepKey: 'r', stepType: 'repeat', repeatCount: 6, children: [
      step({ stepKey: 'on', durationKind: 'distance', durationValue: 400, durationUnit: 'meters', plannedNotes: 'vdot_interval' }),
      step({ stepKey: 'off', stepType: 'recover', durationValue: 90 }),
    ] }),
  ]));
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'motif');
  if (items[0].kind !== 'motif') return;
  assert.deepEqual(items[0].steps.map((entry) => entry.heightPercent), [undefined, undefined]);
});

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
  // The ruler lines up with the chart: chapter weights add up to the items' weights.
  const segments = buildStructureSegments(fartlek);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  assert.equal(sum(chapters.map((chapter) => chapter.weight)), sum(layoutStructure(segments).map((item) => item.weight)));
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

test('a narrow chapter shortens its name; formulas stay whole', () => {
  assert.equal(abbreviateChapter('Warmup'), 'War.');
  assert.equal(abbreviateChapter('חימום'), 'חימ׳');
  assert.equal(abbreviateChapter('Run'), 'Run');
  assert.equal(abbreviateChapter('2 × 27s'), '2 × 27s');
  assert.equal(abbreviateChapter('4 × 100 m strides'), 'Strides');
});

test('a folded step describes every repetition', () => {
  const items = layoutStructure(buildStructureSegments(fartlek));
  const motif = items.find((item) => item.kind === 'motif' && item.repeats === 10);
  assert.ok(motif && motif.kind === 'motif');
  if (!motif || motif.kind !== 'motif') return;
  assert.equal(describeSegment(motif.steps[0].segment).repetition, 'In each of the 10 repetitions');
});

test('the bar draws the motif and the ruler, without a ×N badge or repeat signs', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StepsStructureBar } = await server.ssrLoadModule('/src/app/components/planning/WorkoutStructureBar.tsx');
    const markup = renderToStaticMarkup(createElement(StepsStructureBar, { steps: fartlek, height: 56 }));
    assert.equal((markup.match(/class="g-motif"/g) ?? []).length, 2);
    assert.doesNotMatch(markup, /g-motif-times|>×10</, 'the ruler already says 10 ×');
    assert.equal((markup.match(/class="g-step-fill"/g) ?? []).length, 1 + 2 + 4 + 1, 'warm-up, one stride and its rest, one repetition, cool-down');
    assert.equal((markup.match(/<button[^>]*data-strip="true"/g) ?? []).length, 2, 'warm-up and cool-down are slivers');
    assert.match(markup, /flex:0 0 10px/);
    assert.match(markup, /data-testid="structure-ruler"/);
    assert.match(markup, /data-main="true"[^>]*>.*?<span class="g-ruler-name">10 × \(2m \+ 1m \+ 1m \+ 1m\)</);
    assert.match(markup, /data-testid="structure-lengths"[^>]*>(<span[^>]*>[^<]*<\/span>){4}<\/span>/, 'one length under each block of the main round');
    assert.match(markup, /data-main="true" style="color:rgb\(255, 173, 114\)">4:20</, 'the fastest pace of the main part is the warmest');
    assert.equal((markup.match(/class="g-ruler-detail"/g) ?? []).length, 4, 'every chapter has a second line');
    assert.match(markup, /data-strip="true" title="Warmup · 20m"[^>]*><span class="g-ruler-name"><\/span>/, 'a sliver names itself in its title only');
    assert.doesNotMatch(markup, /g-step-label/, 'nothing is written inside a block');
    assert.match(markup, /height:100%/);
    assert.doesNotMatch(markup, /‖|𝄆|𝄇/);
  } finally {
    await server.close();
  }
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
  assert.match(chapters[1].label, /^6 × 1\.00\s*km$/);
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
    assert.match(titles[0], /^Main part · 6 × 1\.00\s*km$/);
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

test('a progression without a set is one main chapter, its paces coloured and its steps never slivers', async () => {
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
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StepsStructureBar } = await server.ssrLoadModule('/src/app/components/planning/WorkoutStructureBar.tsx');
    const markup = renderToStaticMarkup(createElement(StepsStructureBar, { steps: workout, height: 56 }));
    assert.equal((markup.match(/class="g-step-pace"[^>]*data-main="true"/g) ?? []).length, 6, 'every progression step shows its pace');
    assert.equal((markup.match(/min-width:34px/g) ?? []).length, 12, 'six blocks and six lengths keep their width');
  } finally {
    await server.close();
  }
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

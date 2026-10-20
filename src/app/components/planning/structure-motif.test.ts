import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { buildStructureSegments } from './builder-structure.ts';
import { MOTIF_MIN_REPEATS, buildStructureChapters, compactExtent, describeSet, isStrideRepetition, layoutStructure } from './structure-motif.ts';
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

test('a set of three or more repetitions folds into one motif weighted by the whole set', () => {
  const items = layoutStructure(buildStructureSegments(fartlek));
  assert.deepEqual(items.map((item) => item.kind), ['step', 'step', 'step', 'step', 'step', 'motif', 'step']);
  const motif = items[5];
  assert.equal(motif.kind, 'motif');
  if (motif.kind !== 'motif') return;
  assert.equal(motif.repeats, 10);
  assert.equal(motif.weight, 3000);
  assert.equal(motif.steps.length, 4);
  assert.ok(motif.steps.every((entry) => entry.segment.folded));
  // Faster is taller: 4:20 full height, 5:10 the floor, the others in between.
  assert.deepEqual(motif.steps.map((entry) => entry.heightPercent), [78, 67, 100, 45]);
  assert.ok(MOTIF_MIN_REPEATS === 3);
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
  assert.deepEqual([compactExtent(a), compactExtent(b), compactExtent(c)], ['2′', '45″', '1:30']);
  assert.match(compactExtent(d), /^400 /);
  assert.equal(describeSet([a], 6), '6 × 2′');
  assert.equal(describeSet([a, c], 5), '5 × (2′ + 1:30)');
});

test('chapters name warm-up, cool-down and every set, the longest as the main set', () => {
  const chapters = buildStructureChapters(buildStructureSegments(fartlek));
  assert.equal(chapters.length, 4);
  assert.deepEqual(chapters.map((chapter) => chapter.main), [false, false, true, false]);
  assert.equal(chapters[2].label, '10 × (2′ + 1′ + 1′ + 1′)');
  assert.equal(chapters[2].weight, 3000);
  assert.match(chapters[0].label, / 20′$/);
  assert.equal(chapters[1].label, '2 × (27″ + 35″)');
  // The ruler lines up with the chart: chapter weights add up to the items' weights.
  const segments = buildStructureSegments(fartlek);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  assert.equal(sum(chapters.map((chapter) => chapter.weight)), sum(layoutStructure(segments).map((item) => item.weight)));
});

test('no ruler for a workout without a repeat set', () => {
  assert.deepEqual(buildStructureChapters(buildStructureSegments([step({ durationValue: 40, durationUnit: 'minutes' })])), []);
});

test('a folded step describes every repetition', () => {
  const items = layoutStructure(buildStructureSegments(fartlek));
  const motif = items.find((item) => item.kind === 'motif');
  assert.ok(motif && motif.kind === 'motif');
  if (!motif || motif.kind !== 'motif') return;
  assert.equal(describeSegment(motif.steps[0].segment).repetition, 'In each of the 10 repetitions');
});

test('the bar draws the motif with ×N and the ruler, without repeat signs', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StepsStructureBar } = await server.ssrLoadModule('/src/app/components/planning/WorkoutStructureBar.tsx');
    const markup = renderToStaticMarkup(createElement(StepsStructureBar, { steps: fartlek, height: 56 }));
    assert.equal((markup.match(/class="g-motif"/g) ?? []).length, 1);
    assert.match(markup, /class="g-motif-times"[^>]*>×10</);
    assert.equal((markup.match(/class="g-step-fill"/g) ?? []).length, 1 + 4 + 4 + 1, 'warm-up, 2 × strides, one repetition, cool-down');
    assert.match(markup, /data-testid="structure-ruler"/);
    assert.match(markup, /data-main="true"[^>]*>10 × \(2′ \+ 1′ \+ 1′ \+ 1′\)</);
    assert.match(markup, /height:100%/);
    assert.doesNotMatch(markup, /‖|𝄆|𝄇/);
  } finally {
    await server.close();
  }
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
  assert.match(chapters[1].label, /^6 × \(1\.00\s*km \+ 1:30\)$/);
  assert.equal(isStrideRepetition([{ durationUnit: 'meters', durationValue: 101 }]), false);
  assert.equal(isStrideRepetition([{ durationUnit: 'km', durationValue: 0.1 }]), true);
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { buildStepChapters } = await server.ssrLoadModule('/src/app/components/planning/scheduled-step-rows.ts');
    assert.deepEqual(buildStepChapters(workout).map((chapter: { title: string }) => chapter.title).slice(1), ['Main set', 'Strides']);
  } finally {
    await server.close();
  }
});

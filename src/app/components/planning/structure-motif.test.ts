import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { buildStructureSegments } from './builder-structure.ts';
import { MOTIF_MIN_REPEATS, abbreviateChapter, buildStructureChapters, compactExtent, describeSet, layoutStructure } from './structure-motif.ts';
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

test('every chapter gets a name and a length, and the longest set is the main set', () => {
  const chapters = buildStructureChapters(buildStructureSegments(fartlek));
  assert.equal(chapters.length, 4);
  assert.deepEqual(chapters.map((chapter) => chapter.main), [false, false, true, false]);
  assert.deepEqual([chapters[2].label, chapters[2].detail], ['10 × (2′ + 1′ + 1′ + 1′)', '']);
  assert.equal(chapters[2].weight, 3000);
  assert.deepEqual([chapters[0].label, chapters[0].detail], ['Warmup', '20′']);
  // A set with recovery: the running steps as the formula, the recovery on the second line.
  assert.deepEqual([chapters[1].label, chapters[1].detail], ['2 × 27″', 'Recover 35″']);
  assert.deepEqual([chapters[3].label, chapters[3].detail], ['Cooldown', '20′']);
  // The ruler lines up with the chart: chapter weights add up to the items' weights.
  const segments = buildStructureSegments(fartlek);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  assert.equal(sum(chapters.map((chapter) => chapter.weight)), sum(layoutStructure(segments).map((item) => item.weight)));
});

test('a long run without a set gets the same ruler, its longest running step as the main chapter', () => {
  const chapters = buildStructureChapters(buildStructureSegments([
    step({ stepKey: 'wu', stepType: 'warmup', durationKind: 'distance', durationValue: 2, durationUnit: 'km' }),
    step({ stepKey: 'long', durationKind: 'distance', durationValue: 16, durationUnit: 'km', plannedNotes: '5:20' }),
    step({ stepKey: 'cd', stepType: 'cooldown', durationKind: 'distance', durationValue: 2, durationUnit: 'km' }),
  ]));
  assert.deepEqual(chapters.map((chapter) => chapter.label), ['Warmup', 'Run', 'Cooldown']);
  assert.deepEqual(chapters.map((chapter) => chapter.main), [false, true, false]);
  assert.ok(chapters.every((chapter) => chapter.detail.endsWith('km')));
});

test('a narrow chapter shortens its name; a set formula stays whole', () => {
  assert.equal(abbreviateChapter('Warmup'), 'War.');
  assert.equal(abbreviateChapter('חימום'), 'חימ׳');
  assert.equal(abbreviateChapter('Run'), 'Run');
  assert.equal(abbreviateChapter('6 × 400 m'), '6 × 400 m');
});

test('a folded step describes every repetition', () => {
  const items = layoutStructure(buildStructureSegments(fartlek));
  const motif = items.find((item) => item.kind === 'motif');
  assert.ok(motif && motif.kind === 'motif');
  if (!motif || motif.kind !== 'motif') return;
  assert.equal(describeSegment(motif.steps[0].segment).repetition, 'In each of the 10 repetitions');
});

test('the bar draws the motif and the ruler, without a ×N badge or repeat signs', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StepsStructureBar } = await server.ssrLoadModule('/src/app/components/planning/WorkoutStructureBar.tsx');
    const markup = renderToStaticMarkup(createElement(StepsStructureBar, { steps: fartlek, height: 56 }));
    assert.equal((markup.match(/class="g-motif"/g) ?? []).length, 1);
    assert.doesNotMatch(markup, /g-motif-times|>×10</, 'the ruler already says 10 ×');
    assert.equal((markup.match(/class="g-step-fill"/g) ?? []).length, 1 + 4 + 4 + 1, 'warm-up, 2 × strides, one repetition, cool-down');
    assert.match(markup, /data-testid="structure-ruler"/);
    assert.match(markup, /data-main="true"[^>]*><span class="g-ruler-name">10 × \(2′ \+ 1′ \+ 1′ \+ 1′\)</);
    assert.equal((markup.match(/class="g-ruler-detail"/g) ?? []).length, 4, 'every chapter has a second line');
    assert.doesNotMatch(markup, /g-step-label/, 'nothing is written inside a block');
    assert.match(markup, /height:100%/);
    assert.doesNotMatch(markup, /‖|𝄆|𝄇/);
  } finally {
    await server.close();
  }
});

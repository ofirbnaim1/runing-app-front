import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import { buildStepChapters, findMainPartPace } from './scheduled-step-rows.ts';
import { buildStructureSegments } from './builder-structure.ts';

const step = (o: Partial<ResolvedWorkoutStep> & { stepKey: string; stepType: string }): ResolvedWorkoutStep => ({
  durationKind: 'time', durationValue: 1, durationUnit: 'minutes', repeatCount: null, plannedNotes: '', advancementType: '',
  targetKind: '', resolvedDisplayText: '', resolvedPaceSecondsPerKm: null, resolvedHeartRateBpm: null, effortLabel: '',
  isNumericComparable: true, children: [], ...o,
} as unknown as ResolvedWorkoutStep);

// Aviv's fartlek: four steps per round, each with its own pace, one of them short.
const fartlek = [
  step({ stepKey: 'w', stepType: 'warmup', durationValue: 15, resolvedPaceSecondsPerKm: 340 }),
  step({ stepKey: 'f', stepType: 'repeat', repeatCount: 10, children: [
    step({ stepKey: 'a', stepType: 'run', durationValue: 2, resolvedPaceSecondsPerKm: 280 }),
    step({ stepKey: 'b', stepType: 'run', durationValue: 1, resolvedPaceSecondsPerKm: 290 }),
    step({ stepKey: 'c', stepType: 'run', durationValue: 27, durationUnit: 'seconds', resolvedPaceSecondsPerKm: 260 }),
    step({ stepKey: 'd', stepType: 'recover', durationValue: 1, resolvedPaceSecondsPerKm: 310 }),
  ] }),
  step({ stepKey: 'c2', stepType: 'cooldown', durationValue: 10, resolvedPaceSecondsPerKm: 345 }),
];

test('strides read as rounds × length (Strides 4×100 m), not as a count of times', () => {
  const chapters = buildStepChapters([
    step({ stepKey: 'w', stepType: 'warmup', durationKind: 'distance', durationValue: 3, durationUnit: 'km', resolvedPaceSecondsPerKm: 422 }),
    step({ stepKey: 's', stepType: 'repeat', repeatCount: 4, children: [
      step({ stepKey: 's1', stepType: 'run', durationKind: 'distance', durationValue: 100, durationUnit: 'meters' }),
      step({ stepKey: 's2', stepType: 'recover', durationValue: 60, durationUnit: 'seconds' }),
    ] }),
  ]);
  const strides = chapters.find((chapter) => chapter.key === 's');
  assert.equal(strides?.title, 'Strides');
  assert.equal(strides?.strides, '4×100 m');
  assert.equal(chapters[0].strides, '');
});

test('every step of a set gets its own line and pace, the set is the main chapter', () => {
  const chapters = buildStepChapters(fartlek);
  assert.equal(chapters.length, 3);
  const set = chapters[1];
  assert.equal(set.main, true);
  assert.equal(set.repeatCount, 10);
  assert.deepEqual(set.items.map((item) => item.pace), ['4:40', '4:50', '4:20', '5:10']);
  assert.equal(set.items[3].intensity, 'recovery');
  assert.match(set.items[2].text, /27/);
  assert.equal(chapters[0].main, false);
  assert.equal(chapters[0].repeatCount, null);
  assert.equal(chapters[0].items[0].pace, '5:40');
});

test('a set duration covers all rounds', () => {
  const set = buildStepChapters(fartlek)[1];
  // (2′ + 1′ + 27″ + 1′) × 10 = 44:30
  assert.match(set.duration, /44:30/);
});

test('timeline lines share their link keys with the chart blocks', () => {
  const chapterKeys = buildStepChapters(fartlek).flatMap((chapter) => chapter.items.map((item) => item.linkKey));
  const segmentKeys = new Set(buildStructureSegments(fartlek).map((segment) => segment.linkKey));
  for (const key of chapterKeys) assert.ok(segmentKeys.has(key), key);
});

test('the step list renders chapters, linked lines and the hint', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { ScheduledStepList } = await server.ssrLoadModule('/src/app/components/planning/ScheduledStepList.tsx');
    const html = renderToStaticMarkup(createElement(ScheduledStepList, { steps: fartlek, activeKey: 'f/c', onSelect: () => {} }));
    assert.equal((html.match(/class="g-step-chapter"/g) ?? []).length, 3);
    assert.match(html, /data-main="true"/);
    assert.equal((html.match(/class="g-step-line"/g) ?? []).length, 6);
    assert.equal((html.match(/data-linked="true"/g) ?? []).length, 1);
    assert.match(html, /4:20/);
    assert.match(html, /Tap a block in the chart or a line/);
    const still = renderToStaticMarkup(createElement(ScheduledStepList, { steps: fartlek }));
    assert.match(still, /disabled/);
  } finally {
    await server.close();
  }
});

test('the ring is the average pace of the whole main part, rests left out', () => {
  const intervals = [
    step({ stepKey: 'w', stepType: 'warmup', durationValue: 20, resolvedPaceSecondsPerKm: 340 }),
    step({ stepKey: 'i', stepType: 'repeat', repeatCount: 5, children: [
      step({ stepKey: 'i1', stepType: 'run', durationKind: 'distance', durationValue: 1500, durationUnit: 'meters', plannedNotes: '4:00', effortLabel: 'I', resolvedPaceSecondsPerKm: 240 }),
      step({ stepKey: 'i2', stepType: 'recover', durationValue: 90, durationUnit: 'seconds', resolvedPaceSecondsPerKm: 600 }),
    ] }),
    step({ stepKey: 'c', stepType: 'cooldown', durationValue: 10, resolvedPaceSecondsPerKm: 345 }),
  ];
  const ring = findMainPartPace(intervals);
  assert.equal(ring?.paceSecondsPerKm, 240);
  assert.equal(ring?.seconds, 5 * 360);
  assert.equal(ring?.label, 'I');

  // A progression: the average of all its steps, weighted by time.
  const progression = findMainPartPace([
    step({ stepKey: 'p1', stepType: 'run', durationKind: 'distance', durationValue: 2, durationUnit: 'km', plannedNotes: '4:30', resolvedPaceSecondsPerKm: 270 }),
    step({ stepKey: 'p2', stepType: 'run', durationKind: 'distance', durationValue: 2, durationUnit: 'km', plannedNotes: '4:10', resolvedPaceSecondsPerKm: 250 }),
  ]);
  assert.equal(progression?.paceSecondsPerKm, 260);
});

test('an easy run with timed strides has no ring, and 20s strides are never the main part', () => {
  const easyWithStrides = [
    step({ stepKey: 'r', stepType: 'run', durationValue: 30, resolvedPaceSecondsPerKm: 278 }),
    step({ stepKey: 's', stepType: 'repeat', repeatCount: 4, children: [
      step({ stepKey: 's1', stepType: 'run', durationValue: 20, durationUnit: 'seconds', plannedNotes: '4:38', resolvedPaceSecondsPerKm: 278 }),
      step({ stepKey: 's2', stepType: 'recover', durationValue: 90, durationUnit: 'seconds', resolvedPaceSecondsPerKm: 600 }),
    ] }),
  ];
  assert.equal(findMainPartPace(easyWithStrides), null);
  const strides = buildStepChapters(easyWithStrides).find((chapter) => chapter.key === 's');
  assert.equal(strides?.main, false);
  assert.equal(strides?.title, 'Strides');
  assert.equal(buildStepChapters(easyWithStrides)[0].title, 'Run');
});

// 2026-12-25 TMPO·20K@M-2s: one steady step between warm-up and cool-down was titled "Run", not the main part.
test('a steady main part of one step is titled "Main part" with its extent', () => {
  const chapters = buildStepChapters([
    step({ stepKey: 'w', stepType: 'warmup', durationKind: 'open', durationValue: null as unknown as number }),
    step({ stepKey: 't', stepType: 'run', durationKind: 'distance', durationValue: 20, durationUnit: 'km', resolvedPaceSecondsPerKm: 215, plannedNotes: '@M-2s' }),
    step({ stepKey: 'c', stepType: 'cooldown', durationKind: 'open', durationValue: null as unknown as number }),
  ]);
  const main = chapters.find((chapter) => chapter.key === 't');
  assert.equal(main?.main, true);
  assert.match(main?.title ?? '', /^Main part · \S/);
  assert.equal(chapters[0].title, 'Warmup');
});

// 2026-12-22 TMPO·12K›4×1.6K written step by step: the step list titled it "Main part · Main part". It reads its shape.
test('a main part written step by step never says "Main part" twice', () => {
  const tempo = [
    step({ stepKey: 'w', stepType: 'warmup', durationValue: 20, resolvedPaceSecondsPerKm: 271 }),
    step({ stepKey: 't', stepType: 'run', durationKind: 'distance', durationValue: 12, durationUnit: 'km', resolvedPaceSecondsPerKm: 212 }),
    step({ stepKey: 'r0', stepType: 'recover', durationValue: 4 }),
    ...[198, 195, 192, 192].flatMap((pace, index) => [
      step({ stepKey: `m${index}`, stepType: 'run', durationKind: 'distance', durationValue: 1.6, durationUnit: 'km', resolvedPaceSecondsPerKm: pace }),
      step({ stepKey: `r${index + 1}`, stepType: 'recover', durationValue: 2, resolvedPaceSecondsPerKm: 600, effortLabel: 'Walk' }),
    ]),
    step({ stepKey: 'c', stepType: 'cooldown', durationValue: 10, resolvedPaceSecondsPerKm: 271 }),
  ];
  const main = buildStepChapters(tempo).filter((chapter) => chapter.main);
  assert.equal(main.length, 1);
  assert.equal(main[0].title, 'Main part · 12 km + 4 × 1.6 km');

  // A progression with rests between its steps is still named a progression: the rests carry no pace to compare.
  const progression = [
    step({ stepKey: 'p1', stepType: 'run', durationValue: 10, resolvedPaceSecondsPerKm: 300 }),
    step({ stepKey: 'q1', stepType: 'recover', durationValue: 1 }),
    step({ stepKey: 'p2', stepType: 'run', durationValue: 10, resolvedPaceSecondsPerKm: 280 }),
    step({ stepKey: 'q2', stepType: 'recover', durationValue: 1 }),
    step({ stepKey: 'p3', stepType: 'run', durationValue: 10, resolvedPaceSecondsPerKm: 260 }),
  ];
  assert.equal(buildStepChapters(progression).find((chapter) => chapter.main)?.title, 'Main part · Progression');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { effortWord, feelInPlaceOfTarget, floatName, isRestType, segmentName, segmentTypeOf, typeChips } from './segment-ladder-filters.ts';
import type { StepBlock } from '../../../utils/plannedVsActualSummary.ts';

const block = (over: Partial<StepBlock>): StepBlock => ({
  key: `b${over.stepIndex ?? 0}`, stepIndex: 0, kind: 'work', repNumber: 1, status: 'in_range', splitLabel: '800 m',
  plannedDistanceKm: 0.8, plannedTimeSeconds: null, actualDistanceKm: 0.8, actualTimeSeconds: 270,
  targetUnit: 'pace', targetFast: 335, targetSlow: 345, oneSided: false,
  actualPaceSeconds: 338, avgHr: 160, deviation: 0, widthPercent: 10, completionShare: 1, partial: false, workLabel: 'rep',
  ...over,
});

const recovery = (stepIndex: number, over: Partial<StepBlock> = {}) =>
  block({ stepIndex, kind: 'recovery', repNumber: null, restKind: 'recover', floatFeel: null, ...over });

test('a step type follows Garmin: warm-up, run, a float by its feel, recovery, rest, cool-down', () => {
  assert.equal(segmentTypeOf(block({ kind: 'warmup' })), 'warmup');
  assert.equal(segmentTypeOf(block({ kind: 'cooldown' })), 'cooldown');
  assert.equal(segmentTypeOf(block({})), 'run');
  assert.equal(segmentTypeOf(recovery(1, { floatFeel: 'Medium' })), 'float-Medium');
  assert.equal(segmentTypeOf(recovery(1, { floatFeel: 'Fast' })), 'float-Fast');
  assert.equal(segmentTypeOf(recovery(1)), 'recover');
  assert.equal(segmentTypeOf(recovery(1, { restKind: 'rest' })), 'rest');
});

test('a run segment set at E or easy is named Easy, not Run (owner 2026-12-07, 6×(1m@fast+1m@E))', () => {
  assert.match(segmentName({ targetLabel: 'E' }), /^(קל|Easy)$/);
  assert.match(segmentName({ targetLabel: 'E+10s' }), /^(קל|Easy)$/);
  assert.match(segmentName({ targetLabel: 'easy' }), /^(קל|Easy)$/);
  assert.match(segmentName({ targetLabel: 'fast' }), /^(ריצה|Run)$/);
  assert.match(segmentName({ targetLabel: 'T' }), /^(ריצה|Run)$/);
  assert.match(segmentName({ targetLabel: null }), /^(ריצה|Run)$/);
});

test('a step by feel without a target names its feel where the bar stands (owner 2026-11-30)', () => {
  const none = { targetUnit: null, targetFast: null, targetSlow: null };
  assert.match(feelInPlaceOfTarget(block({ ...none, targetLabel: 'fast' })) ?? '', /^(מהיר|Fast)$/);
  assert.match(feelInPlaceOfTarget(block({ ...none, targetLabel: 'medium' })) ?? '', /^(בינוני|Medium)$/);
  assert.match(feelInPlaceOfTarget(block({ ...none, targetLabel: 'easy' })) ?? '', /^(קל|Easy)$/);
  assert.match(feelInPlaceOfTarget(recovery(1, { ...none, floatFeel: 'Medium' })) ?? '', /^(בינוני|Medium)$/);
  // A target keeps its bar; a step with neither a target nor a feel keeps the empty bar it had.
  assert.equal(feelInPlaceOfTarget(block({ targetLabel: 'fast' })), null);
  assert.equal(feelInPlaceOfTarget(block({ ...none })), null);
  assert.equal(feelInPlaceOfTarget(recovery(1, { ...none, floatFeel: 'M' })), null);
});

test('only the rest types list the rests after the segments', () => {
  assert.equal(isRestType(null), false);
  assert.equal(isRestType('run'), false);
  assert.equal(isRestType('warmup'), false);
  assert.ok(isRestType('recover'));
  assert.ok(isRestType('rest'));
  assert.ok(isRestType('float-Medium'));
});

test('one chip per type in Garmin order with its count, a float named "Medium" not "Recovery"', () => {
  const fartlek = [
    block({ stepIndex: 0, kind: 'warmup' }),
    block({ stepIndex: 1 }), recovery(2, { floatFeel: 'Medium' }),
    block({ stepIndex: 3 }), recovery(4, { floatFeel: 'Medium' }),
    block({ stepIndex: 5, kind: 'cooldown' }),
  ];
  const chips = typeChips(fartlek);
  assert.deepEqual(chips.map((chip) => [chip.key, chip.count]), [['warmup', 1], ['run', 2], ['float-Medium', 2], ['cooldown', 1]]);
  assert.match(chips[2].label, /^(בינוני|Medium)$/);
  assert.ok(chips.every((chip) => !/התאוששות|Recovery/.test(chip.label)));
  // A workout of a single type has nothing to filter.
  assert.deepEqual(typeChips([block({ stepIndex: 1 }), block({ stepIndex: 2 })]), []);
});

test('strides have a chip of their own after the warm-up, counted per stride (owner 2026-11-30)', () => {
  const blocks = [block({ stepIndex: 0, kind: 'warmup' }), block({ stepIndex: 5 }), block({ stepIndex: 9, kind: 'cooldown' })];
  const chips = typeChips(blocks, 4);
  assert.deepEqual(chips.map((chip) => [chip.key, chip.count]), [['warmup', 1], ['strides', 4], ['run', 1], ['cooldown', 1]]);
  assert.equal(chips[1].label, 'Strides');
  assert.deepEqual(typeChips(blocks).map((chip) => chip.key), ['warmup', 'run', 'cooldown']);
});

test('a float at a pace has its own chip named like the code, after the feels', () => {
  const blocks = [
    block({ stepIndex: 1 }), recovery(2, { floatFeel: 'M' }),
    block({ stepIndex: 3 }), recovery(4, { floatFeel: 'Medium' }), recovery(5),
  ];
  assert.deepEqual(typeChips(blocks).map((chip) => [chip.key, chip.label]).slice(1, 3).map(([key]) => key), ['float-Medium', 'float-M']);
  assert.equal(typeChips(blocks).find((chip) => chip.key === 'float-M')?.label, '@M');
  assert.equal(floatName('T-5s'), '@T-5s');
  assert.match(floatName('Fast'), /^(מהיר|Fast)$/);
});

test('the effort word comes from a feel target only', () => {
  assert.match(effortWord({ targetLabel: 'medium' }) ?? '', /^(בינוני|Medium)$/);
  assert.match(effortWord({ targetLabel: 'fast' }) ?? '', /^(מהיר|Fast)$/);
  assert.equal(effortWord({ targetLabel: 'T' }), null);
  assert.equal(effortWord({ targetLabel: null }), null);
});

test('the table names an E segment Easy and a fast one Run (owner 2026-12-07)', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { SegmentsTable } = await server.ssrLoadModule('/src/app/components/workouts/review/ReviewCards.tsx');
    const html = renderToStaticMarkup(createElement(SegmentsTable, { blocks: [
      block({ stepIndex: 1, key: 'f1', targetLabel: 'fast', targetUnit: null }),
      block({ stepIndex: 2, key: 'e2', targetLabel: 'E' }),
    ] }));
    const nameOf = (index: number) => html.split(`data-testid="review-segment-${index}"`)[1]?.split('g-ladder-time')[0] ?? '';
    assert.match(nameOf(1), /(ריצה|Run)/);
    assert.match(nameOf(2), /(קל|Easy)/);
    assert.doesNotMatch(nameOf(2), /(ריצה|Run)/);
  } finally {
    await server.close();
  }
});

test('the card offers the type chips and "open all" only when there is something to filter or open', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { SegmentsTable } = await server.ssrLoadModule('/src/app/components/workouts/review/ReviewCards.tsx');
    const blocks = [
      block({ stepIndex: 1, key: 'r1' }), recovery(2, { key: 'f2', floatFeel: 'Medium', plannedTimeSeconds: 60, plannedDistanceKm: null }),
      block({ stepIndex: 3, key: 'r3' }), recovery(4, { key: 'f4', floatFeel: 'Medium', plannedTimeSeconds: 60, plannedDistanceKm: null }),
      block({ stepIndex: 5, key: 'r5' }),
    ];
    const html = renderToStaticMarkup(createElement(SegmentsTable, { blocks }));
    assert.match(html, /data-testid="review-segments-type-filter"/);
    // The row stays put under a finger: an even grid of chips, nothing scrolls (owner 2026-11-17: no hanging chip).
    const chipRow = html.match(/<div class="([^"]*)" style="([^"]*)" role="group"[^>]*review-segments-type-filter/);
    assert.equal(chipRow?.[1], 'g-ladder-chips');
    assert.match(chipRow?.[2] ?? '', /--chip-cols:3;--chip-cols-wide:3/);
    assert.equal((html.match(/class="g-ladder-chip"/g) ?? []).length, 3);
    assert.match(html, /aria-pressed="true"/);
    // "Open all" heads the chevron column of the table, out of the chips row (owner 2026-11-17).
    const row = html.match(/review-segments-type-filter"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
    assert.doesNotMatch(row, /review-segments-open-all/);
    // One table in workout order (owner 2026-11-30): each float is its own row under its rep, so nothing opens and
    // there is no "open all".
    assert.doesNotMatch(html, /review-segments-open-all/);
    const at = (id: string) => html.indexOf(`data-testid="${id}"`);
    assert.ok(at('review-segment-1') < at('review-segment-1-rest') && at('review-segment-1-rest') < at('review-segment-3'));
    assert.ok(at('review-segment-3') < at('review-segment-3-rest') && at('review-segment-3-rest') < at('review-segment-5'));
    const plain = renderToStaticMarkup(createElement(SegmentsTable, { blocks: [block({ stepIndex: 1 }), block({ stepIndex: 2, key: 'x' })] }));
    assert.doesNotMatch(plain, /review-segments-type-filter/);
    assert.doesNotMatch(plain, /review-segments-open-all/);
  } finally {
    await server.close();
  }
});

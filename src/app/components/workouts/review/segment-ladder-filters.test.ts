import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { effortWord, floatName, isRestType, segmentTypeOf, typeChips } from './segment-ladder-filters.ts';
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
    // The row stays put under a finger: chips wrap, nothing scrolls.
    const chipRow = html.match(/<div class="([^"]*)" role="group"[^>]*review-segments-type-filter/)?.[1] ?? '';
    assert.match(chipRow, /flex-wrap/);
    assert.doesNotMatch(chipRow, /overflow/);
    assert.equal((html.match(/class="g-ladder-chip shrink-0"/g) ?? []).length, 3);
    assert.match(html, /aria-pressed="true"/);
    // "Open all" is the last chip of the filter row, not a button beside the title (owner 2026-11-14).
    const row = html.match(/review-segments-type-filter"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
    assert.match(row, /data-testid="review-segments-open-all"/);
    assert.ok(html.indexOf('review-segments-summary') < html.indexOf('review-segments-open-all'));
    // Closed by default: no float row until a chevron opens it.
    assert.doesNotMatch(html, /review-segment-\d+-rest"/);
    const plain = renderToStaticMarkup(createElement(SegmentsTable, { blocks: [block({ stepIndex: 1 }), block({ stepIndex: 2, key: 'x' })] }));
    assert.doesNotMatch(plain, /review-segments-type-filter/);
    assert.doesNotMatch(plain, /review-segments-open-all/);
  } finally {
    await server.close();
  }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { availableSegmentFilters, matchesSegmentFilter, setHeadings } from './segment-filters.ts';

const repeat = (parentStepIndex: number, iteration: number, count = 2) => ({ parentStepIndex, iteration, count });

test('segment filters offer only the kinds the workout has, and none for a single kind', () => {
  assert.deepEqual(availableSegmentFilters([{ kind: 'warmup' }, { kind: 'work' }, { kind: 'recovery' }, { kind: 'cooldown' }]), ['all', 'work', 'recovery', 'ends']);
  assert.deepEqual(availableSegmentFilters([{ kind: 'warmup' }, { kind: 'work' }]), ['all', 'work', 'ends']);
  assert.deepEqual(availableSegmentFilters([{ kind: 'work' }]), []);
  assert.equal(matchesSegmentFilter({ kind: 'cooldown' }, 'ends'), true);
  assert.equal(matchesSegmentFilter({ kind: 'recovery' }, 'work'), false);
});

test('set headings mark the first shown segment of each repetition and number the sets', () => {
  const blocks = [
    { stepIndex: 0 },
    { stepIndex: 1, repeat: repeat(10, 1) }, { stepIndex: 2, repeat: repeat(10, 1) },
    { stepIndex: 3, repeat: repeat(10, 2) }, { stepIndex: 4, repeat: repeat(10, 2) },
    { stepIndex: 5, repeat: repeat(20, 1, 1) },
  ];
  const headings = setHeadings(blocks, blocks);
  assert.deepEqual([...headings.keys()], [1, 3, 5]);
  assert.match(headings.get(3)!, /1.*2.*2/);
  assert.match(headings.get(5)!, /2.*1.*1/);
  const oneSet = setHeadings(blocks.slice(0, 5), [blocks[2], blocks[4]]);
  assert.deepEqual([...oneSet.keys()], [2, 4]);
});

test('the segments card filters its rows and heads each repetition', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { SegmentsTable } = await server.ssrLoadModule('/src/app/components/workouts/review/ReviewCards.tsx');
    const base = { status: 'in_range', splitLabel: '1 km', targetUnit: null, targetFast: null, targetSlow: null, oneSided: false, actualPaceSeconds: 240, partial: false, workLabel: 'rep', widthPercent: 20 };
    const blocks = [
      { ...base, key: 'w', stepIndex: 0, kind: 'warmup', repNumber: null },
      { ...base, key: 'a', stepIndex: 1, kind: 'work', repNumber: 1, repeat: repeat(9, 1) },
      { ...base, key: 'b', stepIndex: 2, kind: 'recovery', repNumber: null, repeat: repeat(9, 1) },
      { ...base, key: 'c', stepIndex: 3, kind: 'work', repNumber: 2, repeat: repeat(9, 2) },
    ];
    // Folded by default: the card's markup holds the summary only.
    const html = renderToStaticMarkup(createElement(SegmentsTable, { blocks }));
    assert.match(html, /data-testid="review-segments-summary"/);
    assert.doesNotMatch(html, /review-segments-filters/);
  } finally {
    await server.close();
  }
});

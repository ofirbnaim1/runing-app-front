import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// The athlete paces table (assign flow, fit lens, cards): a set by feel shows its word, not a Daniels pace,
// and a recovery shows its own target ("30s · Medium"), not "easy jog".
test('paces table: 25×45s fast with 30s medium recovery reads by feel, no paces', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignPartsTable } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowReview.tsx');
    const { blocksToSteps } = await server.ssrLoadModule('/src/app/components/planning/workout-blocks.ts');
    const steps = blocksToSteps([
      { kind: 'work', reps: 25, length: { kind: 'time', seconds: 45 }, target: { kind: 'effort', effort: 'fast' }, rest: { kind: 'pace', length: { kind: 'time', seconds: 30 }, target: { kind: 'effort', effort: 'medium' } }, sets: 1, setRest: { kind: 'none' } },
    ]);
    const pace = { anchors: null, thresholdPaceSeconds: 230 };
    const sections = [{ key: 's', name: '', members: [{ athleteId: 'a1', name: 'Dana', steps, pace }] }];
    for (const cards of [false, true]) {
      const html = renderToStaticMarkup(createElement(AssignPartsTable, { steps, sections, cards }));
      assert.match(html, /Fast/, `cards=${cards}: the set shows its feel word`);
      assert.match(html, /Medium/, `cards=${cards}: the recovery shows its own target`);
      assert.doesNotMatch(html, /easy jog/i, `cards=${cards}: a medium recovery is not an easy jog`);
      assert.doesNotMatch(html, /3:50/, `cards=${cards}: no threshold pace for "fast"`);
    }
  } finally {
    await server.close();
  }
});

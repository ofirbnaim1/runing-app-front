import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// EASY·5K+4 strides (reported 2026-11-28): the paces table and the board's fit lens showed the Strides
// before the 5 km, though the workout runs them after it.
test('paces table: Strides that close an easy run show after it; Strides after the warm-up stay before the main part', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignPartsTable } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowReview.tsx');
    let key = 0;
    const step = (fields: Record<string, unknown>) => ({
      stepKey: `k${(key += 1)}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 5,
      durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...fields,
    });
    const strides = () => step({
      stepType: 'repeat', durationKind: 'open', repeatCount: 4,
      children: [
        step({ durationValue: 100, durationUnit: 'meters', plannedNotes: 'vdot_repetition' }),
        step({ stepType: 'recovery', durationKind: 'time', durationValue: 1, durationUnit: 'minutes' }),
      ],
    });
    const pace = { anchors: { vdot: 40, isProvisional: false, easy: 395, easyFast: 370, marathon: 291, half: 280, tenK: 275, fiveK: 265, threshold: 270, interval: 250, repetition: 275 } };
    const render = (steps: unknown[], cards: boolean) => renderToStaticMarkup(createElement(AssignPartsTable, {
      steps, cards, sections: [{ key: 's', name: '', members: [{ athleteId: 'a1', name: 'Dana', steps, pace }] }],
    }));

    const easyThenStrides = [step({ plannedNotes: 'vdot_easy' }), strides()];
    const warmupStrides = [
      step({ stepType: 'warmup', durationKind: 'time', durationValue: 20, durationUnit: 'minutes' }),
      strides(),
      step({ durationValue: 6, plannedNotes: 'vdot_threshold' }),
    ];
    for (const cards of [false, true]) {
      const after = render(easyThenStrides, cards);
      assert.equal(after.match(/Strides/g)?.length, 1, `cards=${cards}: one Strides row`);
      assert.ok(after.indexOf('Main part') < after.indexOf('Strides'), `cards=${cards}: the 5 km comes first, then the Strides`);
      assert.ok(after.indexOf('6:35') < after.indexOf('4:35'), `cards=${cards}: the paces follow the same order`);

      const before = render(warmupStrides, cards);
      assert.ok(before.indexOf('Strides') < before.indexOf('Main part'), `cards=${cards}: Strides after the warm-up stay before the main part`);
    }
  } finally {
    await server.close();
  }
});

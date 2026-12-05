import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// The paces card (assign flow, fit lens, board workout card): the main part's km · pace · time and the whole
// workout's km · average pace · time, each once. The main part is the reps only (5×1K@T = 5.0 km at 3:50, 19:10);
// before, the card showed one total and the header mixed the total km with the main part's pace.
test('paces card: main part and whole workout each with km, pace and time', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignPartsTable } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowReview.tsx');
    const { blocksToSteps } = await server.ssrLoadModule('/src/app/components/planning/workout-blocks.ts');
    const minutes = (value: number) => ({ kind: 'time', seconds: value * 60 });
    const steps = blocksToSteps([
      { kind: 'warmup', length: minutes(20), target: { kind: 'anchor', anchor: 'E', offsetSeconds: 0, percent: 100 }, strides: false },
      { kind: 'work', reps: 5, length: { kind: 'distance', meters: 1000 }, target: { kind: 'anchor', anchor: 'T', offsetSeconds: 0, percent: 100 }, rest: { kind: 'jog', length: { kind: 'time', seconds: 60 } }, sets: 1, setRest: { kind: 'none' } },
      { kind: 'cooldown', length: minutes(10), target: { kind: 'anchor', anchor: 'E', offsetSeconds: 0, percent: 100 } },
    ]);
    const pace = { anchors: { easy: 300, marathon: 255, half: 245, threshold: 230, tenK: 222, fiveK: 215, interval: 210, repetition: 195 } };
    const html = renderToStaticMarkup(createElement(AssignPartsTable, {
      steps, cards: true, sections: [{ key: 's', name: '', members: [{ athleteId: 'a1', name: 'Dana', steps, pace }] }],
    }));
    const row = (key: string) => html.match(new RegExp(`data-testid="plan-sum-${key}">(.*?)</tr>`))?.[1] ?? '';
    const main = row('main');
    const whole = row('whole');
    assert.ok(main, 'the main part has its own summary row');
    assert.ok(whole, 'the whole workout has its own summary row');
    assert.match(main, /5\.0/, 'main km: the reps only');
    assert.match(main, /3:50/, 'main pace');
    assert.match(main, /19:10/, 'main time: no jog between the reps');
    assert.doesNotMatch(whole, /3:50/, 'the whole workout shows its own average pace, not the main part\'s');
    assert.doesNotMatch(whole, /5\.0 /, 'the whole workout shows its own km');
    // An easy run without a warm-up or cool-down is its own main part: one row, no duplicate.
    const easy = blocksToSteps([{ kind: 'work', reps: 1, length: { kind: 'distance', meters: 10000 }, target: { kind: 'anchor', anchor: 'E', offsetSeconds: 0, percent: 100 }, rest: { kind: 'none' }, sets: 1, setRest: { kind: 'none' } }]);
    const single = renderToStaticMarkup(createElement(AssignPartsTable, {
      steps: easy, cards: true, sections: [{ key: 's', name: '', members: [{ athleteId: 'a1', name: 'Dana', steps: easy, pace }] }],
    }));
    assert.doesNotMatch(single, /plan-sum-main/);
    assert.match(single, /plan-sum-whole/);
  } finally {
    await server.close();
  }
});

// The board card's header no longer repeats the km and pace the paces card already shows.
test('board workout card: km and pace in the header only when no paces card is shown', async () => {
  const { readFileSync } = await import('node:fs');
  const card = readFileSync(new URL('./BoardWorkoutCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /\{!showsPlan && summary\.meters != null/);
  assert.match(card, /\{!\(planTable && planTable\.steps\.length > 0\) && summary\.meters != null/);
});

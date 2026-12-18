import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// FRTK·8K@5:20+15×(1K@M+400@T): the paces table split the round into "set 2 · 15×1K@M" and "set 3 · 15×400@T",
// as if the 1K were run fifteen times and then the 400s, and each row's time was one rep (4:51, 1:49), so the rows
// did not add up to the main part's 2:22:40 (owner, 2026-12-18).
let key = 0;
const step = (fields: Record<string, unknown>) => ({
  stepKey: `k${(key += 1)}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1,
  durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...fields,
});
const pace = { anchors: { vdot: 50, isProvisional: false, easy: 357, easyFast: 330, marathon: 291, half: 282, tenK: 276, fiveK: 265, threshold: 273, interval: 250, repetition: 230 } };
const render = async (steps: unknown[]) => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignPartsTable } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowReview.tsx');
    const sections = [{ key: 's', name: '', members: [{ athleteId: 'a1', name: 'Dana', steps, pace }] }];
    return [false, true].map((cards) => renderToStaticMarkup(createElement(AssignPartsTable, { steps, sections, cards })));
  } finally {
    await server.close();
  }
};
const strip = (html: string) => html.replace(/[⁦-⁩]/g, '');

test('paces table: a round of two runs is one set, its time the whole block, each run under it per rep', async () => {
  const steps = [
    step({ stepType: 'warmup', durationKind: 'time', durationValue: 15, durationUnit: 'minutes' }),
    step({ durationValue: 8, plannedNotes: 'vdot_marathon+29s' }),
    step({ stepType: 'repeat', durationKind: 'open', repeatCount: 15, children: [
      step({ plannedNotes: 'vdot_marathon' }),
      step({ durationValue: 400, durationUnit: 'meters', plannedNotes: 'vdot_threshold' }),
    ] }),
    step({ stepType: 'cooldown', durationKind: 'time', durationValue: 10, durationUnit: 'minutes' }),
  ];
  for (const [index, html] of (await render(steps)).entries()) {
    const text = strip(html);
    const cards = index === 1;
    assert.match(text, /15×\([^)<]*@M\+[^)<]*@T\)/, `cards=${cards}: the round is named as one block`);
    assert.doesNotMatch(text, /set 3|סט 3/, `cards=${cards}: no third set for the 400s`);
    // 15 × (291 + 109) s = 1:40:00 — the block, not one rep.
    assert.match(text, /1:40:0\d/, `cards=${cards}: the block's time is every round`);
    assert.match(text, /4:51/, `cards=${cards}: the 1K's pace`);
    assert.match(text, /4:33/, `cards=${cards}: the 400's pace`);
  }
  assert.equal((strip((await render(steps))[1]).match(/data-testid="paces-place"/g) ?? []).length, 2, 'cards: a row per run of the round');
});

test('paces table: rounds whose pace changes stay one block, the run that changes shows first ← last and opens to its rounds', async () => {
  const round = (offset: number) => [
    step({ plannedNotes: 'vdot_marathon' }),
    step({ durationValue: 400, durationUnit: 'meters', plannedNotes: offset ? `vdot_threshold+${offset}s` : 'vdot_threshold' }),
  ];
  const steps = [
    step({ stepType: 'warmup', durationKind: 'time', durationValue: 15, durationUnit: 'minutes' }),
    ...round(6), ...round(4), ...round(2),
    step({ stepType: 'cooldown', durationKind: 'time', durationValue: 10, durationUnit: 'minutes' }),
  ];
  for (const [index, html] of (await render(steps)).entries()) {
    const text = strip(html);
    const cards = index === 1;
    assert.match(text, /3×\([^)<]*@M\+[^)<]*@T\)/, `cards=${cards}: three rounds, one block, the anchor without its offset`);
    assert.doesNotMatch(text, /set 2|סט 2|set 4|סט 4/, `cards=${cards}: not a set per run`);
    assert.match(text, /4:39 ← 4:35/, `cards=${cards}: first ← last pace of the 400`);
    assert.match(text, /data-testid="paces-rounds-toggle"/, `cards=${cards}: the run opens to its rounds`);
  }
});

test('paces table: a progression of equal stages stays stages', async () => {
  const steps = [
    step({ plannedNotes: 'vdot_threshold+10s' }),
    step({ plannedNotes: 'vdot_threshold+5s' }),
    step({ plannedNotes: 'vdot_threshold' }),
  ];
  const [table] = await render(steps);
  assert.doesNotMatch(strip(table), /3×\(/, 'no round of a progression');
});

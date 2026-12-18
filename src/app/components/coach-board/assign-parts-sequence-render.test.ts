import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// PROG·3×(2K@M+2K@HM+2K@T+3m): the paces table showed only "3×2km@M" and a total without the jogs (23.4 km),
// while the board preview showed every run and the server's 25.6 km.
test('paces table: a sequence repeat shows every run, and the total counts the jogs at easy pace', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignPartsTable } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowReview.tsx');
    let key = 0;
    const step = (fields: Record<string, unknown>) => ({
      stepKey: `k${(key += 1)}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 2,
      durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...fields,
    });
    const jog = (minutes: number) => step({ stepType: 'recovery', durationKind: 'time', durationValue: minutes, durationUnit: 'minutes' });
    const steps = [
      step({ stepType: 'warmup', durationKind: 'time', durationValue: 20, durationUnit: 'minutes' }),
      step({ stepType: 'repeat', durationKind: 'open', repeatCount: 4, children: [step({ durationValue: 100, durationUnit: 'meters', plannedNotes: 'vdot_repetition' }), jog(1)] }),
      step({ stepType: 'repeat', durationKind: 'open', repeatCount: 3, children: [step({ plannedNotes: 'vdot_marathon' }), step({ plannedNotes: 'vdot_half' }), step({ plannedNotes: 'vdot_threshold' }), jog(3)] }),
      step({ stepType: 'cooldown', durationKind: 'time', durationValue: 10, durationUnit: 'minutes' }),
    ];
    const pace = { anchors: { vdot: 40, isProvisional: false, easy: 357, easyFast: 330, marathon: 291, half: 280, tenK: 275, fiveK: 265, threshold: 270, interval: 250, repetition: 230 } };
    const sections = [{ key: 's', name: '', members: [{ athleteId: 'a1', name: 'Dana', steps, pace }] }];
    for (const cards of [false, true]) {
      const html = renderToStaticMarkup(createElement(AssignPartsTable, { steps, sections, cards }));
      // One block for the round (owner, 2026-12-18), each run of it under it.
      assert.match(html.replace(/[⁦-⁩]/g, ''), /3×\(2[^)<]*@M\+2[^)<]*@HM\+2[^)<]*@T\)/, `cards=${cards}: the sequence is one block`);
      for (const anchor of ['M', 'HM', 'T']) assert.match(html, new RegExp(`2[^@<]*@${anchor}<`), `cards=${cards}: the ${anchor} run of the sequence shows`);
      assert.match(html, /4:51/, `cards=${cards}: M pace`);
      assert.match(html, /4:40/, `cards=${cards}: HM pace`);
      assert.match(html, /4:30/, `cards=${cards}: T pace`);
      assert.match(html, /25\.6/, `cards=${cards}: the total counts the jogs, as the server does`);
    }
  } finally {
    await server.close();
  }
});

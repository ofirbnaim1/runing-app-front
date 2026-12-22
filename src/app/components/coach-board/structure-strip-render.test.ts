import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// The caption and the tips read "4:04/km": the clock once, then the unit once (never "4:04 /km/km").
test('the structure strip names each pace with one per-km unit', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StructureStrip, mainCaption } = await server.ssrLoadModule('/src/app/components/coach-board/StructureStrip.tsx');
    const step = (stepType: string, durationKind: string, durationValue: number, durationUnit: string, plannedNotes: string) => ({
      stepKey: `${stepType}${durationValue}`, stepType, advancementType: 'automatic', durationKind, durationValue, durationUnit, plannedNotes, repeatCount: null, children: [],
    });
    const steps = [
      step('warmup', 'time', 20, 'minutes', 'vdot_easy'),
      { ...step('repeat', '', 0, '', ''), repeatCount: 3, children: [step('run', 'distance', 2, 'km', 'vdot_threshold'), step('recover', 'time', 2, 'minutes', '')] },
      step('cooldown', 'time', 10, 'minutes', 'vdot_easy'),
    ];
    const pace = { anchors: { vdot: 50, isProvisional: false, easy: 325, easyFast: 292, marathon: 257, half: 260, tenK: 248, fiveK: 240, threshold: 244, interval: 224, repetition: 208 } };
    const caption = mainCaption(steps, pace);
    assert.match(caption.pace, /4:04/);
    assert.doesNotMatch(caption.pace, /km/);
    const markup = renderToStaticMarkup(createElement(StructureStrip, { steps, pace }));
    assert.match(markup, /4:04⁩?\/km/);
    assert.doesNotMatch(markup, /\/km\/km/);
  } finally {
    await server.close();
  }
});

// 2026-12-22 (owner, TMPO·12K›4×1.6K): the caption under the chart listed every 1.6K on its own and was cut with "…".
// Runs of one length at one pace join ("4×1.6K@10K", an offset that changes between them left out), and the
// caption breaks only between its parts, never cut.
test('the main caption joins runs of one length and pace, and is never cut', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StructureStrip, mainCaption } = await server.ssrLoadModule('/src/app/components/coach-board/StructureStrip.tsx');
    const step = (key: string, stepType: string, durationKind: string, durationValue: number, durationUnit: string, plannedNotes: string) => ({
      stepKey: key, stepType, advancementType: 'automatic', durationKind, durationValue, durationUnit, plannedNotes, repeatCount: null, children: [],
    });
    const steps = [
      step('w', 'warmup', 'time', 20, 'minutes', 'hr easy'),
      step('t', 'run', 'distance', 12, 'km', 'vdot_marathon-5s'),
      step('r0', 'recover', 'time', 4, 'minutes', ''),
      ...['vdot_10k', 'vdot_10k-3s', 'vdot_10k-6s', 'vdot_10k-6s'].flatMap((notes, index) => [
        step(`m${index}`, 'run', 'distance', 1.6, 'km', notes),
        step(`r${index + 1}`, 'recover', 'time', 2, 'minutes', 'walk'),
      ]),
      step('c', 'cooldown', 'time', 10, 'minutes', 'hr easy'),
    ];
    const caption = mainCaption(steps);
    const plain = caption.parts.map((part: string) => part.replace(/[⁦-⁩]/g, ''));
    assert.equal(plain.length, 2, `parts: ${plain.join(' | ')}`);
    assert.match(plain[0], /^12K@M/);
    assert.equal(plain[1], '4×1.6K@10K');
    const markup = renderToStaticMarkup(createElement(StructureStrip, { steps }));
    assert.match(markup, /g-ss-cap is-parts/);
    assert.doesNotMatch(markup, /…/);
  } finally {
    await server.close();
  }
});

// Bug 2026-11-29 (Amit, 30/11): 5×(1K+1m) then 2×(1K+1m) showed no rest between rep 5 and rep 6. The chart is the
// workout one to one: 7 runs and 7 rests, the rest after the last rep too.
test('the structure strip draws every rest of the workout, also between two sets and after the last rep', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { StructureStrip } = await server.ssrLoadModule('/src/app/components/coach-board/StructureStrip.tsx');
    const step = (stepType: string, durationKind: string, durationValue: number, durationUnit: string, plannedNotes: string) => ({
      stepKey: `${stepType}${durationValue}${plannedNotes}`, stepType, advancementType: 'automatic', durationKind, durationValue, durationUnit, plannedNotes, repeatCount: null, children: [],
    });
    const set = (reps: number, notes: string) => ({ ...step('repeat', '', reps, '', notes), repeatCount: reps, children: [step('run', 'distance', 1, 'km', notes), step('rest', 'time', 1, 'minutes', '')] });
    const steps = [
      step('warmup', 'time', 20, 'minutes', 'vdot_easy'),
      set(5, 'vdot_interval'),
      set(2, 'vdot_interval-5s'),
      step('cooldown', 'time', 10, 'minutes', 'vdot_easy'),
    ];
    const markup = renderToStaticMarkup(createElement(StructureStrip, { steps }));
    assert.equal((markup.match(/g-ss-rep/g) ?? []).length, 7);
    assert.equal((markup.match(/g-ss-rest/g) ?? []).length, 7);
  } finally {
    await server.close();
  }
});

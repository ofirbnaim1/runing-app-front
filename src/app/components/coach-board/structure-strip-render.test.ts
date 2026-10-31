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

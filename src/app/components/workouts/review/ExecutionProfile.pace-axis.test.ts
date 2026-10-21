import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

function block(stepIndex: number, extra: Record<string, unknown>) {
  return {
    key: `b${stepIndex}`, stepIndex, kind: 'work', repNumber: stepIndex, widthPercent: 20, status: 'in_range', deviation: 0,
    targetUnit: 'pace', targetFast: 235, targetSlow: 245, oneSided: false, actualPaceSeconds: 240, partial: false, completionShare: null,
    ...extra,
  };
}

test('the review chart draws a pace axis and heights by pace after the run', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { ExecutionProfile, scaledFillHeight, scaledPlanHeight, targetBand, paceValueText } = await server.ssrLoadModule('/src/app/components/workouts/review/ExecutionProfile.tsx');
    const { buildReviewPaceScale: buildPaceScale } = await server.ssrLoadModule('/src/app/utils/plannedVsActualSummary.ts');
    const fast = block(1, { actualPaceSeconds: 228, deviation: -7, status: 'big' });
    const slow = block(2, { actualPaceSeconds: 252, deviation: 7, status: 'big' });
    const scale = buildPaceScale([fast, slow]);
    assert.ok(scale);
    // Faster is taller; the plan outline reaches the middle of the target range for both reps.
    assert.ok(scaledFillHeight(fast, scale) > scaledFillHeight(slow, scale));
    assert.equal(scaledPlanHeight(fast, scale), scaledPlanHeight(slow, scale));
    assert.equal(scaledFillHeight(block(3, { status: 'not_run' }), scale), 0);
    // No pace anywhere (a heart-rate run without GPS): no axis.
    assert.equal(buildPaceScale([block(4, { targetUnit: 'hr', actualPaceSeconds: null })]), null);

    // The target range is a dashed band between its two paces; the pace run is written over each column.
    const band = targetBand(fast, scale);
    assert.ok(band && band.height >= 6 && band.bottom > 0);
    assert.equal(targetBand(block(5, { oneSided: true }), scale), null);
    assert.equal(paceValueText(fast, scale), '3:48');
    assert.equal(paceValueText(block(6, { kind: 'recovery' }), scale), null);

    // Fitted to the run (the screenshot of 2026-10-21): fast reps at 3:00–3:50, a 5:30 warm-up and a 7:00 recovery jog
    // give round labels inside 3:00–5:30 only, at most four, with no 2:00 or 7:00.
    const fitted = buildPaceScale([
      block(10, { kind: 'warmup', targetFast: 320, targetSlow: 340, actualPaceSeconds: 330 }),
      block(11, { targetFast: 180, targetSlow: 185, actualPaceSeconds: 178 }),
      block(12, { kind: 'recovery', targetUnit: null, targetFast: null, targetSlow: null, actualPaceSeconds: 420 }),
      block(13, { targetFast: 225, targetSlow: 235, actualPaceSeconds: 245 }),
    ]);
    assert.ok(fitted && fitted.ticks.length >= 2 && fitted.ticks.length <= 4);
    assert.ok(fitted.ticks.every((tick) => tick >= 170 && tick <= 350), String(fitted.ticks));
    assert.ok(fitted.slow < 420 && fitted.fast > 150);

    const html = renderToStaticMarkup(createElement(ExecutionProfile as never, { blocks: [fast, slow] } as never));
    assert.match(html, /data-testid="execution-pace-axis"/);
    assert.equal(html.match(/data-testid="execution-target-band"/g)?.length, 2);
    assert.ok(html.includes('>3:48<') && html.includes('>4:12<'), 'pace run over each column');
    for (const tick of scale.ticks) {
      const label = `${Math.floor(tick / 60)}:${String(tick % 60).padStart(2, '0')}`;
      assert.ok(html.includes(`>${label}<`), `tick ${label} is labelled`);
    }
  } finally {
    await server.close();
  }
});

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
    const { ExecutionProfile, scaledFillHeight, scaledPlanHeight } = await server.ssrLoadModule('/src/app/components/workouts/review/ExecutionProfile.tsx');
    const { buildPaceScale } = await server.ssrLoadModule('/src/app/utils/plannedVsActualSummary.ts');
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

    const html = renderToStaticMarkup(createElement(ExecutionProfile as never, { blocks: [fast, slow] } as never));
    assert.match(html, /data-testid="execution-pace-axis"/);
    for (const tick of scale.ticks) {
      const label = `${Math.floor(tick / 60)}:${String(tick % 60).padStart(2, '0')}`;
      assert.ok(html.includes(`>${label}<`), `tick ${label} is labelled`);
    }
  } finally {
    await server.close();
  }
});

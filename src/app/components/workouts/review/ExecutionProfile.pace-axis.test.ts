import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

function block(stepIndex: number, extra: Record<string, unknown>) {
  return {
    key: `b${stepIndex}`, stepIndex, kind: 'work', repNumber: stepIndex, widthPercent: 20, status: 'in_range', deviation: 0,
    targetUnit: 'pace', targetFast: 235, targetSlow: 245, oneSided: false, actualPaceSeconds: 240, partial: false, completionShare: null,
    plannedDistanceKm: 0.8, plannedTimeSeconds: null, actualDistanceKm: 0.8, actualTimeSeconds: 192,
    ...extra,
  };
}

// The drawing itself runs in the browser; the server render holds everything around it.
test('the review chart opens on the main segment, with its numbers and the view options', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { ExecutionProfile } = await server.ssrLoadModule('/src/app/components/workouts/review/ExecutionProfile.tsx');
    const warm = block(1, { kind: 'warmup', repNumber: null, status: 'none', targetUnit: null, targetFast: null, targetSlow: null, actualPaceSeconds: 330, deviation: null, plannedDistanceKm: 3, actualDistanceKm: 3, actualTimeSeconds: 990 });
    const html = renderToStaticMarkup(createElement(ExecutionProfile as never, { blocks: [warm, block(2, {}), block(3, {})] } as never));
    assert.match(html, /data-testid="execution-stage"/);
    assert.match(html, /data-testid="execution-filter-warm"[^>]*|aria-pressed="false"[^>]*data-testid="execution-filter-warm"/);
    assert.doesNotMatch(html, /execution-filter-strides/, 'no strides in the run, no chip');
    assert.match(html, /aria-pressed="true"[^>]*data-testid="execution-color-result"/);
    assert.match(html, /data-testid="execution-panel-title">2×800m</);
    assert.ok(html.includes('>4:00<'), 'the pace of the set, without the warm-up');

    // Strides only: no main part, so nothing can be hidden and there is nothing to filter.
    const alone = renderToStaticMarkup(createElement(ExecutionProfile as never, { blocks: [warm] } as never));
    assert.doesNotMatch(alone, /execution-filter-warm/);
  } finally {
    await server.close();
  }
});

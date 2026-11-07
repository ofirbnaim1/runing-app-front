import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

function block(extra: Record<string, unknown>) {
  return {
    key: 'b0', stepIndex: 0, kind: 'work', repNumber: 1, widthPercent: 20, status: 'in_range', deviation: 0,
    targetUnit: 'pace', targetFast: 375, targetSlow: 390, oneSided: false, actualPaceSeconds: 859,
    plannedDistanceKm: null, plannedTimeSeconds: 480, actualDistanceKm: 0.1, actualTimeSeconds: 85,
    partial: true, endedByLap: false, completionShare: 0.18,
    ...extra,
  };
}

// Idan's Fartlek 8-10-12 (2026-10-23): the 8 min step ended with the lap button after 1:25.
test('a step ended early with the lap button reads "skipped", not just "done in part"', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { setLang } = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    setLang('he');
    const { describeBlockResult } = await server.ssrLoadModule('/src/app/components/workouts/review/ExecutionProfile.tsx');
    const { blockColumnMark } = await server.ssrLoadModule('/src/app/components/workouts/review/execution-columns.ts');
    const skipped = block({ endedByLap: true });
    assert.equal(describeBlockResult(skipped), 'דולג בכפתור ההקפה · 1:25 מתוך 8:00');
    assert.equal(blockColumnMark(skipped), 'דולג');
    const byDistance = block({ endedByLap: true, plannedDistanceKm: 2, plannedTimeSeconds: null, actualDistanceKm: 0.5 });
    assert.equal(describeBlockResult(byDistance), 'דולג בכפתור ההקפה · 0.50 מתוך 2.00 ק"מ');
    // Cut short without the lap button (the run was stopped): still "done in part".
    assert.match(describeBlockResult(block({})), /^בוצע חלקית/);
  } finally {
    await server.close();
  }
});

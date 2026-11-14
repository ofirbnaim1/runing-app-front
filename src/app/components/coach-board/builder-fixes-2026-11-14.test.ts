import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// 2026-11-14, coach's list: a recovery by distance, minutes as "m" (never "מ'", the meters sign), the workout's fixed
// description visible and editable in the builder, and ↑/↓ on race-day splits.
test('builder fixes 2026-11-14', async (t) => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignFlowEdit } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowEdit.tsx');
    const { BlockBuilder } = await server.ssrLoadModule('/src/app/components/planning/BlockBuilder.tsx');
    const { RaceDayEditor } = await server.ssrLoadModule('/src/app/components/coach-board/RaceDayParts.tsx');
    const { buildRaceDayPlans } = await server.ssrLoadModule('/src/app/components/coach-board/race-plan.ts');
    const blocks = await server.ssrLoadModule('/src/app/components/planning/workout-blocks.ts');

    await t.test('a recovery offers time or distance, and a distance one shows meters chips', () => {
      const base = blocks.defaultBlocks();
      const work = base.find((block: { kind: string }) => block.kind === 'work');
      const measured = base.map((block: { kind: string }) => (block === work
        ? { ...work, rest: { kind: 'jog', length: { kind: 'distance', meters: 200 } } }
        : block));
      const html = renderToStaticMarkup(createElement(BlockBuilder, { blocks: measured, onChange: () => {}, code: 'INT', duplicateName: null }));
      // The test run renders the source (English) strings.
      assert.match(html, />Time</, 'time option');
      assert.match(html, />Distance</, 'distance option');
      assert.match(html, /aria-checked="true"[^>]*>Distance</, 'distance chosen for a 200 m jog');
    });

    await t.test('the description is shown, marked as written by the app, and can go back to it', () => {
      const steps = blocks.blocksToSteps(blocks.defaultBlocks());
      const common = { scope: 'For Dana', code: 'INT · 10×400m@I', workoutType: 'Intervals', steps, blocks: null, onBlocksChange: () => {}, pace: { anchors: null } };
      const auto = renderToStaticMarkup(createElement(AssignFlowEdit, { ...common, description: 'Speed work.', autoDescription: 'Speed work.', onDescriptionChange: () => {} }));
      assert.match(auto, /data-testid="assign-flow-description-input"[^>]*>Speed work\.</);
      assert.match(auto, /Written by the app from the blocks/);
      assert.doesNotMatch(auto, /assign-flow-description-reset/);
      const own = renderToStaticMarkup(createElement(AssignFlowEdit, { ...common, description: 'My own words', autoDescription: 'Speed work.', onDescriptionChange: () => {} }));
      assert.match(own, /assign-flow-description-reset/);
      assert.match(own, /Back to the written text/);
      const none = renderToStaticMarkup(createElement(AssignFlowEdit, common));
      assert.doesNotMatch(none, /assign-flow-description/, 'no field where there is nothing to edit');
    });

    await t.test('race-day splits have ↑/↓, the first up and the last down disabled', () => {
      const [plan] = buildRaceDayPlans({
        blockedDates: [{ date: '2026-10-24', reason: 'race', eventId: 'r1', title: 'מרוץ', distanceKm: 10, goalTime: '45:00', racePriority: 'A' }],
        assignments: [], unplannedDates: new Set(), today: '2026-10-20',
      });
      const html = renderToStaticMarkup(createElement(RaceDayEditor, { plan, edit: undefined, athleteName: 'Dana', onChange: () => {}, onApprove: () => {}, onReject: () => {} }));
      const rows = plan.segments.length;
      assert.ok(rows >= 2);
      assert.equal((html.match(/data-testid="race-move-up"/g) ?? []).length, rows, 'an up arrow per split');
      assert.equal((html.match(/data-testid="race-move-down"/g) ?? []).length, rows, 'a down arrow per split');
      assert.equal((html.match(/disabled=""[^>]*data-testid="race-move-(up|down)"/g) ?? []).length, 2, 'first up and last down are off');
    });
  } finally {
    await server.close();
  }
});

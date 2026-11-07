import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// 2026-11-07: the athlete's paces card floated beside the blocks on the computer. It belongs in the blocks column,
// under the block rows and "הוספת בלוק", not above the builder.
test('the paces card renders inside the blocks column, after "הוספת בלוק"', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignFlowEdit } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowEdit.tsx');
    const { defaultBlocks, blocksToSteps } = await server.ssrLoadModule('/src/app/components/planning/workout-blocks.ts');
    const blocks = defaultBlocks();
    const steps = blocksToSteps(blocks);
    const html = renderToStaticMarkup(createElement(AssignFlowEdit, {
      scope: 'For Dana', code: 'INT · 10×400m@I', workoutType: 'Intervals', steps, blocks, onBlocksChange: () => {},
      pace: { anchors: null }, athletePaces: createElement('section', { className: 'g-af-edit-paces', 'data-testid': 'assign-flow-edit-paces' }, 'paces'),
    }));
    assert.match(html, /class="g-bb-col"/, "blocks column rendered");
    const add = html.indexOf('g-bb-add');
    const paces = html.indexOf('data-testid="assign-flow-edit-paces"');
    const builder = html.indexOf('data-testid="block-builder"');
    assert.ok(add > 0 && paces > add, 'paces card comes after "הוספת בלוק"');
    assert.ok(paces > builder, 'paces card sits inside the builder, not above it');
  } finally {
    await server.close();
  }
});

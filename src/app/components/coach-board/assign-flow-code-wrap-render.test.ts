import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// 2026-12-13 (coach's phone): in "שיבוץ אימון" › עריכה a three-block code ran off the card, since its title broke only
// after "·" and the chain of blocks joined by "›" stayed one unbreakable line.
test('the code in the assign flow edit step may wrap after every › and ·, never inside a part', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { AssignFlowEdit } = await server.ssrLoadModule('/src/app/components/coach-board/AssignFlowEdit.tsx');
    const code = 'INTV·2×(1.6K@T+400)›4×(1.6K@T-5s+400)›4×(1.6K@10K+5s+400)·~19KM';
    const html = renderToStaticMarkup(createElement(AssignFlowEdit, {
      scope: 'x', code, workoutType: 'Intervals', steps: [], onBlocksChange: () => {}, pace: { anchors: null },
      notes: '', onNotesChange: () => {}, onDescriptionChange: () => {},
    }));
    const title = /data-testid="assign-flow-code"><bdi dir="ltr">([\s\S]*?)<\/bdi>/.exec(html)?.[1] ?? '';
    const parts = [...title.matchAll(/<span class="whitespace-nowrap">([^<]*)<\/span>/g)].map((match) => match[1]);
    assert.deepEqual(parts, ['INTV·', '2×(1.6K@T+400)›', '4×(1.6K@T-5s+400)›', '4×(1.6K@10K+5s+400)·', '~19KM']);
    assert.equal((title.match(/<wbr\/>/g) ?? []).length, parts.length - 1);
  } finally {
    await server.close();
  }
});

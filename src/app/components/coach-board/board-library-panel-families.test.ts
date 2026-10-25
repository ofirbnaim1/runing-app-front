import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the board side panel: a families tab beside the Library, its content shown when chosen', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { BoardLibraryPanel } = await server.ssrLoadModule('/src/app/components/coach-board/BoardLibraryPanel.tsx');
    const base = {
      layout: { open: true, width: 320 },
      onLayoutChange: () => {},
      targets: [],
      templates: [],
      folders: [],
      favorites: [],
      recent: [],
      onToggleFavorite: () => {},
      isDragging: () => false,
      onBeginDrag: () => {},
      families: createElement('div', { 'data-testid': 'families-content' }),
    };
    const library = renderToStaticMarkup(createElement(BoardLibraryPanel, base));
    assert.match(library, /data-tab="families"/);
    assert.doesNotMatch(library, /data-testid="families-content"/);
    const collapsed = renderToStaticMarkup(createElement(BoardLibraryPanel, { ...base, layout: { open: false, width: 320 } }));
    assert.match(collapsed, /data-testid="coach-board-families-rail"/);

    const families = renderToStaticMarkup(createElement(BoardLibraryPanel, { ...base, tab: 'families' }));
    assert.match(families, /data-testid="families-content"/);

    const without = renderToStaticMarkup(createElement(BoardLibraryPanel, { ...base, families: null, tab: 'families' }));
    assert.doesNotMatch(without, /data-tab="families"|families-content/);
  } finally {
    await server.close();
  }
});

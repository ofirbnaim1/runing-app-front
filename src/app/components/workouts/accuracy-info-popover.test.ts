import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the accuracy info button renders closed in Hebrew with accessible state', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
  i18n.setLang('he');
  try {
    const mod = await server.ssrLoadModule('/src/app/components/workouts/AccuracyInfoPopover.tsx');
    const html = renderToStaticMarkup(createElement(mod.AccuracyInfoPopover as never));
    assert.match(html, /איך זה מחושב\?/);
    assert.match(html, /aria-expanded="false"/);
    assert.doesNotMatch(html, /accuracy-info-panel/);
  } finally {
    await server.close();
  }
});

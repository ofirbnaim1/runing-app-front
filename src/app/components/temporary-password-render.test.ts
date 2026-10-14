import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the temporary password panel shows the password, a labelled copy button and the one-time notice', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { TemporaryPasswordPanel, TEMPORARY_PASSWORD_NOTICE } = await server.ssrLoadModule('/src/app/components/TemporaryPasswordDialog.tsx');
    const markup = renderToStaticMarkup(createElement(TemporaryPasswordPanel, { temporaryPassword: 'ABCD2345', copyStatus: 'Copied.', onCopy: () => {} }));
    assert.match(markup, />ABCD2345</);
    assert.match(markup, /aria-label="Copy temporary password"/);
    assert.ok(markup.includes(TEMPORARY_PASSWORD_NOTICE));
    assert.match(TEMPORARY_PASSWORD_NOTICE, /shown only once and expires in 24 hours/);
    assert.match(markup, /aria-live="polite">Copied\.</);
  } finally {
    await server.close();
  }
});

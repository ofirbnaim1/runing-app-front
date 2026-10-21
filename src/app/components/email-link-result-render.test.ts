import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the email link result panel announces success politely and warnings as alerts', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { EmailLinkResultPanel } = await server.ssrLoadModule('/src/app/components/EmailLinkResultDialog.tsx');
    const sent = renderToStaticMarkup(createElement(EmailLinkResultPanel, { tone: 'success', message: 'Invite email sent to a@b.c.' }));
    assert.match(sent, /role="status"/);
    assert.match(sent, /Invite email sent to a@b\.c\./);
    const failed = renderToStaticMarkup(createElement(EmailLinkResultPanel, { tone: 'warning', message: 'Could not send.' }));
    assert.match(failed, /role="alert"/);
    assert.match(failed, /Could not send\./);
  } finally {
    await server.close();
  }
});

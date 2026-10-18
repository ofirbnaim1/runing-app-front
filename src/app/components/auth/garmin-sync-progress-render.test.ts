import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the sync block shows the Hebrew progress copy while syncing and a calm confirmation when done', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    (await server.ssrLoadModule('/src/app/i18n/i18n.ts')).setLang('he');
    const { GarminSyncProgress } = await server.ssrLoadModule('/src/app/components/auth/GarminSyncProgress.tsx');
    const syncing = renderToStaticMarkup(createElement(GarminSyncProgress, { phase: 'syncing' }));
    assert.match(syncing, /מתבצע סנכרון הנתונים…/);
    assert.match(syncing, /role="progressbar"/);
    assert.match(syncing, /האימונים האחרונים יופיעו/);

    const done = renderToStaticMarkup(createElement(GarminSyncProgress, { phase: 'done' }));
    assert.match(done, /הסנכרון הושלם/);
    assert.doesNotMatch(done, /progressbar/);
  } finally {
    await server.close();
  }
});

test('the indeterminate bar is static under prefers-reduced-motion', () => {
  const css = readFileSync('src/styles/index.css', 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.g-indeterminate::after \{\s*animation: none;/);
});

test('the Garmin connect screen is one dvh-based screen with safe-area padding and one primary action', () => {
  const frame = readFileSync('src/app/components/auth/GarminScreenFrame.tsx', 'utf8');
  const connect = readFileSync('src/app/screens/ConnectGarmin.tsx', 'utf8');
  assert.match(frame, /env\(safe-area-inset-bottom\)/);
  assert.match(frame, /env\(safe-area-inset-top\)/);
  assert.doesNotMatch(frame + connect, /\b\d*vh\b|min-h-screen/);
  assert.equal(connect.match(/g-btn-accent/g)?.length, 1);
  assert.doesNotMatch(connect, /What we'll access|Your data is secure/);
});

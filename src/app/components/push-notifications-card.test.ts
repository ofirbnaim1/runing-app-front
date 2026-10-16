import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('the notifications card renders each support state with the right controls', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  // The Vite-loaded module graph has its own i18n instance, so the language is set through it.
  const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
  i18n.setLang('he');
  try {
    const mod = await server.ssrLoadModule('/src/app/components/PushNotificationsCard.tsx');
    const noop = () => undefined;
    const render = (state: string, extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(mod.PushNotificationsCardView as never, {
      state, busy: false, error: '', message: '', workoutCompleted: true,
      onEnable: noop, onDisable: noop, onTest: noop, onToggleWorkoutCompleted: noop, ...extra,
    } as never));

    const can = render('can-enable');
    assert.match(can, /התראות לטלפון/);
    assert.match(can, /הפעלת התראות/);
    assert.match(can, /min-h-11/);
    assert.doesNotMatch(can, /role="switch"/);

    const on = render('enabled');
    assert.match(on, /שלח התראת בדיקה/);
    assert.match(on, /כיבוי במכשיר הזה/);
    assert.match(on, /כשמתאמן מסיים אימון מתוזמן/);
    assert.match(on, /role="switch"[^>]*checked=""/);
    assert.doesNotMatch(render('enabled', { workoutCompleted: false }), /checked=""/);
    assert.doesNotMatch(on, /הפעלת התראות/);

    const ios = render('ios-install');
    assert.match(ios, /מסך הבית/);
    assert.match(ios, /<ol/);
    assert.doesNotMatch(ios, /<button/);

    assert.match(render('denied'), /חסומות/);
    assert.doesNotMatch(render('denied'), /<button/);
    assert.match(render('unsupported'), /data-push-state="unsupported"/);
    assert.match(render('server-disabled'), /עדיין לא זמינות/);
    assert.doesNotMatch(render('server-disabled'), /<button/);

    assert.match(render('can-enable', { error: 'boom' }), /role="alert"[^>]*>boom</);
    assert.match(render('enabled', { message: 'ok' }), /role="status"[^>]*>ok</);
  } finally {
    i18n.setLang('en');
    await server.close();
  }
});

test('Settings shows the card for coaches only', () => {
  const settings = readFileSync('src/app/screens/Settings.tsx', 'utf8');
  assert.match(settings, /\{!isAthlete \? <PushNotificationsCard \/> : null\}/);
});

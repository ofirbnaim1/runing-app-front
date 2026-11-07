import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

type Handler = (event: unknown) => void;

function loadServiceWorker(windows: Array<Record<string, unknown>> = []) {
  const handlers: Record<string, Handler> = {};
  const shown: Array<{ title: string; options: Record<string, unknown> }> = [];
  const opened: string[] = [];
  const scope = {
    location: { origin: 'https://app.example.com' },
    addEventListener: (name: string, handler: Handler) => { handlers[name] = handler; },
    registration: { showNotification: (title: string, options: Record<string, unknown>) => { shown.push({ title, options }); return Promise.resolve(); } },
    clients: {
      matchAll: () => Promise.resolve(windows),
      openWindow: (url: string) => { opened.push(url); return Promise.resolve(null); },
    },
  };
  vm.runInNewContext(readFileSync(resolve(process.cwd(), 'public/push-sw.js'), 'utf8'), { self: scope, URL });
  return { handlers, shown, opened };
}

test('push shows an RTL Hebrew notification with the icon, tag and deep link', async () => {
  const { handlers, shown } = loadServiceWorker();
  const waits: Promise<unknown>[] = [];
  const payload = { title: '✅ דנה סיים/ה אימון', body: 'Tempo · 8.0 ק"מ', url: '/workouts/scheduled/aw-1?athleteEmail=a%40b.c', tag: 'workout-aw-1' };
  handlers.push({ data: { json: () => payload, text: () => '' }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);

  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, '✅ דנה סיים/ה אימון');
  assert.equal(shown[0].options.dir, 'rtl');
  assert.equal(shown[0].options.lang, 'he');
  assert.equal(shown[0].options.tag, 'workout-aw-1');
  assert.equal(shown[0].options.icon, '/icons/icon-192.png');
  assert.equal(shown[0].options.badge, '/icons/icon-192.png');
  assert.equal(JSON.stringify(shown[0].options.data), JSON.stringify({ url: '/workouts/scheduled/aw-1?athleteEmail=a%40b.c' }));
});

test('push always shows something, even for an empty or unreadable payload', () => {
  const { handlers, shown } = loadServiceWorker();
  handlers.push({ data: null, waitUntil: () => undefined });
  assert.equal(shown.length, 1);
  assert.equal(shown[0].title, "Ofir's Running Club");
});

test('clicking focuses an open app window and navigates it', async () => {
  const calls: string[] = [];
  const client = {
    url: 'https://app.example.com/settings',
    focus: () => { calls.push('focus'); return Promise.resolve(client); },
    navigate: (url: string) => { calls.push(`navigate ${url}`); return Promise.resolve(client); },
  };
  const { handlers, opened } = loadServiceWorker([client]);
  const waits: Promise<unknown>[] = [];
  handlers.notificationclick({ notification: { close: () => calls.push('close'), data: { url: '/workouts/scheduled/aw-1' } }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
  await Promise.all(waits);

  assert.deepEqual(calls, ['close', 'focus', 'navigate https://app.example.com/workouts/scheduled/aw-1']);
  assert.deepEqual(opened, []);
});

test('clicking opens a new window when no app window is open, and never leaves the origin', async () => {
  const { handlers, opened } = loadServiceWorker([]);
  const waits: Promise<unknown>[] = [];
  const click = (url: string) => handlers.notificationclick({ notification: { close: () => undefined, data: { url } }, waitUntil: (p: Promise<unknown>) => waits.push(p) });
  click('/workouts/scheduled/aw-2');
  click('https://evil.example.org/phish');
  await Promise.all(waits);

  assert.deepEqual(opened, ['https://app.example.com/workouts/scheduled/aw-2', 'https://app.example.com/']);
});

test('vite config pulls push-sw.js into the generated service worker', () => {
  assert.match(readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8'), /importScripts:\s*\['push-sw\.js'\]/);
});

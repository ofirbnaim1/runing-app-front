import assert from 'node:assert/strict';
import test from 'node:test';
import { readAddressParam, replaceAddressParam } from './addressParam.ts';

function fakeWindow(href: string) {
  const calls: { state: unknown; url: string }[] = [];
  const win = {
    location: { href },
    history: {
      state: { key: 'k1', idx: 3 },
      replaceState(state: unknown, _title: string, url: string) {
        calls.push({ state, url });
        win.location.href = new URL(url, href).href;
      },
    },
  };
  (globalThis as { window?: unknown }).window = win;
  return calls;
}

test('replaceAddressParam sets and removes a parameter in place, keeping the router state', () => {
  const calls = fakeWindow('https://app.test/planning/assignments?view=board#top');
  replaceAddressParam('week', '2026-11-08');
  assert.equal(readAddressParam('week'), '2026-11-08');
  assert.equal(readAddressParam('view'), 'board');
  assert.deepEqual(calls[0], { state: { key: 'k1', idx: 3 }, url: '/planning/assignments?view=board&week=2026-11-08#top' });
  replaceAddressParam('week', '2026-11-08');
  assert.equal(calls.length, 1, 'no write when nothing changes');
  replaceAddressParam('week', null);
  assert.equal(readAddressParam('week'), null);
  delete (globalThis as { window?: unknown }).window;
});

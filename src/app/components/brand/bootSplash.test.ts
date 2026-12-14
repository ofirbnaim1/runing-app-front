import assert from 'node:assert/strict';
import test from 'node:test';

// Owner 2026-12-13: opening the app, the logo filled once and then again. A new version taking over reloaded the
// page at once, and the splash after the reload started the fill from the beginning.

const store = new Map<string, string>();
const listeners = new Set<() => void>();
const doc = { visibilityState: 'visible' as 'visible' | 'hidden' };
Object.assign(globalThis, {
  sessionStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); },
  },
  document: {
    get visibilityState() { return doc.visibilityState; },
    addEventListener: (_: string, listener: () => void) => { listeners.add(listener); },
    removeEventListener: (_: string, listener: () => void) => { listeners.delete(listener); },
  },
});

const { splashStartedAt, splashEnded, isSplashUp, reloadWhenUnseen } = await import('./bootSplash.ts');

test('a splash after a reload under it carries on from the first one instead of filling again', () => {
  const first = splashStartedAt(1_000_000);
  assert.equal(first, 1_000_000);
  // The new version reloaded the page 900ms in: the fill goes on from 900ms.
  assert.equal(splashStartedAt(1_000_900), 1_000_000);
  // A start long ago is a closed app: the fill starts again.
  assert.equal(splashStartedAt(1_020_000), 1_020_000);
});

test('a new version reloads at once only while the splash covers the screen', () => {
  let reloads = 0;
  assert.equal(isSplashUp(), true);
  reloadWhenUnseen(() => { reloads += 1; });
  assert.equal(reloads, 1);

  splashEnded();
  assert.equal(store.size, 0);
  reloadWhenUnseen(() => { reloads += 1; });
  assert.equal(reloads, 1, 'the app is on screen: no restart in front of the person');
  listeners.forEach((listener) => listener());
  assert.equal(reloads, 1, 'still visible');
  doc.visibilityState = 'hidden';
  listeners.forEach((listener) => listener());
  assert.equal(reloads, 2, 'reloads once the app is in the background');
  assert.equal(listeners.size, 0);
});

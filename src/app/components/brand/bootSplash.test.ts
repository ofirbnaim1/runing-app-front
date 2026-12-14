import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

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

const { splashStartedAt, splashEnded, reloadWhenUnseen, splashStillHeight } = await import('./bootSplash.ts');

// Owner's screen recording 2026-12-14 (installed iPhone app, 874pt screen): half a second into the fill the logo
// jumped about 32pt lower, when the window grew by the top safe area under the splash.
test('in the installed iPhone app the splash is as tall as the screen, so the logo does not move with the window', () => {
  const iphone = { standalone: true, screenHeight: 874, innerWidth: 402 };
  // The window before the first screen is built (short by the top safe area) and after: the same splash height.
  assert.equal(splashStillHeight({ ...iphone, innerHeight: 812 }), 874);
  assert.equal(splashStillHeight({ ...iphone, innerHeight: 874 }), 874);
  // Safari, Android and the computer: the splash fills the window as before.
  assert.equal(splashStillHeight({ ...iphone, standalone: false, innerHeight: 760 }), null);
  assert.equal(splashStillHeight({ standalone: undefined, screenHeight: 915, innerWidth: 412, innerHeight: 800 }), null);
  // The phone on its side: the screen's height is still the portrait one.
  assert.equal(splashStillHeight({ standalone: true, screenHeight: 874, innerWidth: 874, innerHeight: 402 }), null);

  const splash = readFileSync(new URL('./BrandSplash.tsx', import.meta.url), 'utf-8');
  assert.match(splash, /className="rc-splash" style=\{stillHeight \? \{ bottom: 'auto', height: stillHeight \} : undefined\}/);
});

test('a splash after a reload under it carries on from the first one instead of filling again', () => {
  const first = splashStartedAt(1_000_000);
  assert.equal(first, 1_000_000);
  // The new version reloaded the page 900ms in: the fill goes on from 900ms.
  assert.equal(splashStartedAt(1_000_900), 1_000_000);
  // A start long ago is a closed app: the fill starts again.
  assert.equal(splashStartedAt(1_020_000), 1_020_000);
});

// Owner 2026-12-14: on the sign-in screen the logo showed, went away and showed again a little lower. A new version
// that took over while the splash was still up reloaded the page under it, and the splash is gone while it comes back.
test('a new version never reloads in front of the person, not under the splash either', () => {
  let reloads = 0;
  // The splash is still up (nothing ended it) and the app is on screen.
  reloadWhenUnseen(() => { reloads += 1; });
  assert.equal(reloads, 0, 'under the splash: no reload, the logo would show twice');

  splashEnded();
  assert.equal(store.size, 0);
  listeners.forEach((listener) => listener());
  assert.equal(reloads, 0, 'still visible');
  doc.visibilityState = 'hidden';
  listeners.forEach((listener) => listener());
  assert.equal(reloads, 1, 'reloads once the app is in the background');
  assert.equal(listeners.size, 0);

  reloadWhenUnseen(() => { reloads += 1; });
  assert.equal(reloads, 2, 'already in the background: at once');
});

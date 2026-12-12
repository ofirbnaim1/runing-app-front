import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SEAL_DEVICE_KEY, emailHash, isSealAudience, isSealDevice, noteSealAccount } from './sealAudience.ts';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf-8');

// Owner 2026-12-12: the splash waits so the seal's letters are seen filling; everyone else keeps the short splash.
test('with the seal the splash shows at once and stays for the whole fill', () => {
  const splash = source('./BrandSplash.tsx');
  assert.match(splash, /const SEAL_VISIBLE_MS = 1700;/);
  assert.match(splash, /return seal \? \{ showAfter: 0, minVisible: SEAL_VISIBLE_MS \} : \{ showAfter: SHOW_AFTER_MS, minVisible: MIN_VISIBLE_MS \};/);
  assert.match(splash, /splashTiming\(isSealDevice\(\)\)/);
  // The stay covers the reveal's own appear + fill.
  const reveal = source('./BrandNameReveal.tsx');
  const seconds = (name: string) => Number(reveal.match(new RegExp(`const ${name} = ([0-9.]+);`))![1]);
  assert.ok(1700 > (seconds('APPEAR_S') + seconds('FILL_S')) * 1000 + 250);
});

const memoryStore = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

test('the seal is only for the owner until it opens to everyone', () => {
  assert.equal(isSealAudience({ email: 'runner@example.com' }), false);
  assert.equal(isSealAudience({ email: '' }), false);
  assert.equal(isSealAudience(null), false);
  assert.equal(isSealAudience({ email: 'runner@example.com', isGlobalOwner: true }), true);
});

test('the address hash ignores case and spaces', () => {
  assert.equal(emailHash(' Runner@Example.com '), emailHash('runner@example.com'));
  assert.match(emailHash('runner@example.com'), /^[0-9a-f]{8}$/);
});

test('a sign-in of another account never marks the device, the owner marks it for good', () => {
  const store = memoryStore();
  noteSealAccount({ email: 'runner@example.com' }, store);
  assert.equal(isSealDevice(store), false);
  noteSealAccount({ email: 'coach@example.com', isGlobalOwner: true }, store);
  assert.equal(isSealDevice(store), true);
  noteSealAccount({ email: 'runner@example.com' }, store);
  assert.equal(isSealDevice(store), true);
  assert.equal(isSealDevice(null), false);
});

test('index.html swaps the home-screen icon with the same device key, and the seal files exist', () => {
  const root = new URL('../../../../', import.meta.url);
  const html = readFileSync(new URL('index.html', root), 'utf-8');
  assert.ok(html.includes(`"${SEAL_DEVICE_KEY}"`));
  const manifest = JSON.parse(readFileSync(new URL('public/seal.webmanifest', root), 'utf-8'));
  assert.equal(manifest.name, "Ofir's Running Club");
  // Safari and the installed app do not share storage: the installed seal app opens on the link that marks it.
  assert.equal(manifest.start_url, '/?seal=1');
  assert.equal(manifest.id, '/');
  assert.ok(html.includes('/[?&]seal=1(&|$)/.test(location.search)'));
  for (const icon of manifest.icons) readFileSync(new URL(`public${icon.src}`, root));
  for (const href of html.match(/\/icons\/seal-[a-z0-9-]+\.png/g) ?? []) readFileSync(new URL(`public${href}`, root));
});

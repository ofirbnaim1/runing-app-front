import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { emailHash, isSealAudience, isSealDevice, noteSealAccount } from './sealAudience.ts';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf-8');
const root = new URL('../../../../', import.meta.url);

const memoryStore = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

// Owner 2026-12-12 ("לייצור מלא"): the club seal is the logo for everyone, on every screen and as the app icon.
test('the logo is the club seal for everyone, with no stopwatch left behind', () => {
  const mark = source('./ClubMark.tsx');
  assert.match(mark, /export function ClubMark\(/);
  assert.match(mark, /rc-mark rc-mark--seal/);
  assert.doesNotMatch(mark, /isSealDevice|clubMarkSlice|clubMarkHand/);
  assert.doesNotMatch(source('./BrandNameReveal.tsx'), /clubMarkSlice|clubMarkHand|sliceRef|handRef/);
  const html = readFileSync(new URL('index.html', root), 'utf-8');
  assert.doesNotMatch(html, /rc\.seal\.v1|seal=1|seal\.webmanifest/);
  assert.match(html, /<link rel="icon" type="image\/png" href="\/icons\/seal-32\.png" \/>/);
  // The app icon files are the seal; the trial manifest stays for a device that installed through it.
  for (const name of ['icon-192', 'icon-512', 'icon-maskable-512', 'apple-touch-icon']) {
    const seal = name === 'apple-touch-icon' ? 'seal-apple-touch' : name.replace('icon', 'seal');
    assert.ok(readFileSync(new URL(`public/icons/${name}.png`, root)).equals(readFileSync(new URL(`public/icons/${seal}.png`, root))), name);
  }
  const manifest = JSON.parse(readFileSync(new URL('public/seal.webmanifest', root), 'utf-8'));
  assert.equal(manifest.start_url, '/');
  for (const icon of manifest.icons) readFileSync(new URL(`public${icon.src}`, root));
});

// Owner 2026-12-12: the splash waits so the seal's letters are seen filling.
test('the splash shows at once and stays for the whole fill of the seal', () => {
  const splash = source('./BrandSplash.tsx');
  assert.match(splash, /const VISIBLE_MS = 1700;/);
  assert.doesNotMatch(splash, /SHOW_AFTER_MS|isSealDevice/);
  const reveal = source('./BrandNameReveal.tsx');
  const seconds = (name: string) => Number(reveal.match(new RegExp(`const ${name} = ([0-9.]+);`))![1]);
  assert.ok(1700 > (seconds('APPEAR_S') + seconds('FILL_S')) * 1000 + 250);
  assert.match(reveal, /fillRef\.current\?\.setAttribute\('width', String\(clubSealFill\(p\)\)\);/);
});

// What is still tried on the owner's devices first is marked by his sign-in (the installed-app cure of sign-in).
test('only the owner marks a device, and the mark stays', () => {
  assert.equal(isSealAudience({ email: 'runner@example.com' }), false);
  assert.equal(isSealAudience(null), false);
  assert.equal(isSealAudience({ email: 'runner@example.com', isGlobalOwner: true }), true);
  assert.equal(emailHash(' Runner@Example.com '), emailHash('runner@example.com'));
  const store = memoryStore();
  noteSealAccount({ email: 'runner@example.com' }, store);
  assert.equal(isSealDevice(store), false);
  noteSealAccount({ email: 'coach@example.com', isGlobalOwner: true }, store);
  noteSealAccount({ email: 'runner@example.com' }, store);
  assert.equal(isSealDevice(store), true);
  assert.equal(isSealDevice(null), false);
});

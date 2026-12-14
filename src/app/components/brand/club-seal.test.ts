import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { existsSync } from 'node:fs';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf-8');
const root = new URL('../../../../', import.meta.url);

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
  assert.match(reveal, /<ClubMark faintLetters \/>/);
  assert.match(reveal, /<SealLettersFill \/>/);
});

// Owner 2026-12-13: the splash played twice. Three causes: a new version reloaded the page under it (the fill started
// again), the fill ran on the main thread and froze while the first screen was built, and the splash came one tick
// after the page's first frame.
test('the splash plays once: no reload replays it, the fill never waits on the page, it is in the first frame', () => {
  const sw = readFileSync(new URL('src/registerSW.ts', root), 'utf-8');
  assert.match(sw, /onNeedReload\(\) \{\s*reloadWhenUnseen\(\)/);

  const splash = source('./BrandSplash.tsx');
  assert.doesNotMatch(splash, /'wait'|setTimeout\(\(\) => \{ shownAt/);
  assert.match(splash, /useState<Phase>\(\(\) => \(loading \? 'show' : 'done'\)\)/);
  assert.match(splash, /splashStartedAt\(\)/);
  assert.match(splash, /elapsedMs=\{elapsedMs\}/);

  const reveal = source('./BrandNameReveal.tsx');
  assert.doesNotMatch(reveal, /requestAnimationFrame|setAttribute|clipPath/);
  const css = readFileSync(new URL('src/styles/index.css', root), 'utf-8');
  const block = css.slice(css.indexOf('.rc-wipe {'), css.indexOf('.rc-reveal, .rc-reveal-mark, .rc-wipe, .rc-wipe-in,'));
  assert.match(block, /@keyframes rc-wipe-from-start/);
  // Only opacity and transform move, so the browser runs the reveal off the main thread.
  const moved = [...block.matchAll(/@keyframes[^{]+\{([\s\S]*?)\}\s*\}/g)].flatMap((m) => [...m[1].matchAll(/([a-z-]+):/g)].map((p) => p[1]));
  assert.ok(moved.length > 0);
  for (const property of moved) assert.ok(['opacity', 'transform', 'animation-timing-function'].includes(property), property);
});

// Owner 2026-12-14, installed iPhone app: the logo moved a little lower. The document's height in the installed phone
// app changed when the sign-in screen was built under the splash; the splash now holds that height from its first frame.
test('the splash holds the installed phone app document height from its first frame', () => {
  const glass = readFileSync(new URL('src/styles/glass.css', root), 'utf-8');
  assert.match(glass, /@media \(display-mode: standalone\) and \(max-width: 1023\.98px\) \{\s*html:has\(\.rc-splash\) \{\s*height: 100%;\s*overflow: hidden;/);
  assert.match(glass, /html:has\(\.rc-splash\) body \{\s*height: calc\(100% \+ env\(safe-area-inset-top, 0px\) \+ 1px\);\s*overflow: visible;/);
});

// The owner-first trial ended on 2026-12-12: nothing depends on whose device it is.
test('no owner-first marker is left', () => {
  assert.equal(existsSync(new URL('./sealAudience.ts', import.meta.url)), false);
  assert.doesNotMatch(readFileSync(new URL('src/app/session-provider.tsx', root), 'utf-8'), /sealAudience|noteSealAccount/);
});

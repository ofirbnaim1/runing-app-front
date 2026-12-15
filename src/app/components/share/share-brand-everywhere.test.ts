import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { carouselImages, REPS_ONE_COLUMN_MAX, SUMMARY_BRANDS } from './summaryCardRender.ts';
import { brandedSize, isLightGround, SCREEN_BRAND_BAND } from './screenBrand.ts';
import type { MainSet } from './runSummaryModel.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const renderer = read('src/app/components/share/summaryCardRender.ts');
const composer = read('src/app/components/share/ShareComposer.tsx');
const cards = read('src/app/components/share/ShareScreenCards.tsx');

const mainOf = (count: number) => ({ reps: Array.from({ length: count }, () => ({ length: '1K' })) } as unknown as MainSet);

// Owner 2026-12-15: "more than eight segments come out in two cards, it has to be all in one card".
test('the carousel is the summary and one page with every rep, however many there are', () => {
  for (const count of [2, 8, 9, 14, 28, 40]) {
    assert.deepEqual(carouselImages(mainOf(count)), [{ kind: 'summary' }, { kind: 'reps', page: 2, pages: 2 }], `${count} reps`);
  }
  assert.deepEqual(carouselImages(mainOf(1)), [{ kind: 'summary' }]);
  assert.deepEqual(carouselImages(null), [{ kind: 'summary' }]);
  // The page draws all of them: one column up to twelve, two columns beyond, never a slice of eight.
  assert.equal(REPS_ONE_COLUMN_MAX, 12);
  assert.match(renderer, /drawRepsTable\(ctx, data, main\.reps,/);
  assert.match(renderer, /const two = reps\.length > REPS_ONE_COLUMN_MAX;/);
  assert.doesNotMatch(renderer, /perPage/);
});

// Owner 2026-12-15: "everything shared from the app must offer one of the brandings".
test('the branding chips are offered for every kind of share, and every image draws the pick', () => {
  // One picker, used by the Style pane of every mode and by the cards from the screen.
  assert.equal((composer.match(/data-testid="share-brand"/g) ?? []).length, 1);
  assert.equal((composer.match(/\{brandPicker\}/g) ?? []).length, 2);
  const stylePane = composer.slice(composer.indexOf('data-testid="share-pane-style"'));
  const picker = stylePane.indexOf('{brandPicker}');
  // Outside the summary-only block of the Style pane.
  assert.ok(picker > stylePane.indexOf(') : null}'), 'the picker is not inside the summary-only block');
  assert.match(composer, /brand=\{\{ kind: look\.brand \?\? DEFAULT_SUMMARY_BRAND, club: summaryData\.brand \}\}/);
  // The pages that fill the image are framed by the picked branding.
  assert.equal((renderer.match(/= pageFrame\(ctx, o, solid,/g) ?? []).length, 2);
  for (const brand of SUMMARY_BRANDS) assert.match(renderer.slice(renderer.indexOf('function pageFrame(')), new RegExp(`brand === '${brand}'`), brand);
});

test('a capture from the screen gets the picked branding as a band above it; the coach\'s attachment stays plain', () => {
  for (const brand of SUMMARY_BRANDS) assert.ok(SCREEN_BRAND_BAND[brand] > 0, brand);
  // The band scales with the capture, and the capture itself is not resized.
  assert.deepEqual(brandedSize('bib', 1080, 2000), { width: 1080, height: 2130, band: 130 });
  assert.deepEqual(brandedSize('crest', 2160, 1000), { width: 2160, height: 1500, band: 500 });
  // Each branding gives a different image.
  assert.equal(new Set(SUMMARY_BRANDS.map((brand) => SCREEN_BRAND_BAND[brand])).size, SUMMARY_BRANDS.length);
  assert.equal(isLightGround('rgb(244, 240, 232)'), true);
  assert.equal(isLightGround('rgb(11, 13, 18)'), false);
  assert.equal(isLightGround('transparent'), false);
  assert.match(cards, /brandScreenBlob\(captured, \{ kind: brandKind, club \}\)/);
  // A branding that fails to draw never blocks the share.
  assert.match(cards, /\.catch\(\(\) => \{ if \(live\) setBlob\(captured\); \}\)/);
  // Only the athlete's composer passes a branding; the coach's capture of the athlete's page does not.
  assert.doesNotMatch(read('src/app/components/workouts/AthleteScreenCapture.tsx'), /brand=/);
});

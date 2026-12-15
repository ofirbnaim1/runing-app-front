import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { carouselImages, REPS_ONE_COLUMN_MAX, SUMMARY_BRANDS } from './summaryCardRender.ts';
import { SCREEN_BRANDS, SCREEN_MAX_HEIGHT, SCREEN_MIN_HEIGHT, screenLayout, TAB_HEIGHT, TAB_WIDTH } from './screenBrand.ts';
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
  // One picker in the Style pane of every image mode; the cards from the screen have their own (below).
  assert.equal((composer.match(/data-testid="share-brand"/g) ?? []).length, 1);
  assert.equal((composer.match(/\{brandPicker\}/g) ?? []).length, 1);
  const stylePane = composer.slice(composer.indexOf('data-testid="share-pane-style"'));
  const picker = stylePane.indexOf('{brandPicker}');
  // Outside the summary-only block of the Style pane.
  assert.ok(picker > stylePane.indexOf(') : null}'), 'the picker is not inside the summary-only block');
  // The pages that fill the image are framed by the picked branding.
  assert.equal((renderer.match(/= pageFrame\(ctx, o, solid,/g) ?? []).length, 2);
  for (const brand of SUMMARY_BRANDS) assert.match(renderer.slice(renderer.indexOf('function pageFrame(')), new RegExp(`brand === '${brand}'`), brand);
});

// Owner 2026-12-15: the plain stack "does not look good enough", then: the summary's brandings "do not suit the cards
// from the screen"; of four new directions he kept the sheet, the tab ("a little bigger") and the signature.
test('cards from the screen are framed on the night ground under the title, one width, with one of three brandings', () => {
  assert.deepEqual(SCREEN_BRANDS, ['sheet', 'tab', 'signature']);
  const sizes = [{ width: 1074, height: 1500 }, { width: 1074, height: 900 }];
  for (const brand of SCREEN_BRANDS) {
    const layout = screenLayout(brand, sizes);
    // Every card at one width, centred, in order, with a gap; never shorter than a 4:5 post.
    assert.ok(layout.items.every((item) => item.width === layout.items[0].width && item.x * 2 + item.width === 1080), brand);
    assert.ok(layout.items[1].y > layout.items[0].y + layout.items[0].height, brand);
    assert.ok(layout.height >= SCREEN_MIN_HEIGHT, brand);
    assert.ok(layout.items[0].y > layout.top, `${brand}: the title is above the cards`);
    assert.ok(layout.bottom >= layout.items[1].y + layout.items[1].height && layout.bottom <= layout.height, brand);
  }
  // The sheet holds the cards inside its glass; the tab and the signature lay them 960 wide.
  assert.equal(screenLayout('sheet', sizes).items[0].width, 936);
  assert.equal(screenLayout('tab', sizes).items[0].width, 960);
  // The sheet's date (written to 232 under its top) clears the first card (it ran into it in the first render).
  const sheet = screenLayout('sheet', sizes);
  assert.ok(sheet.items[0].y - sheet.top >= 250);
  // The tab is bigger than in the sketch (84 high, 470 wide).
  assert.ok(TAB_HEIGHT >= 100 && TAB_WIDTH >= 560);
  // The signature writes the club under the cards.
  const sig = screenLayout('signature', sizes);
  assert.ok(sig.bottom - (sig.items[1].y + sig.items[1].height) >= 200);
  // A small card sits in the middle of a 4:5 post.
  const short = screenLayout('tab', [{ width: 1074, height: 300 }]);
  assert.equal(short.height, SCREEN_MIN_HEIGHT);
  assert.ok(short.top > 80);
  // The whole page shrinks to the tallest canvas a browser draws.
  for (const brand of SCREEN_BRANDS) {
    const tall = screenLayout(brand, [{ width: 1074, height: 40000 }]);
    assert.ok(tall.height <= SCREEN_MAX_HEIGHT && tall.items[0].width < 900, brand);
  }
  const frame = read('src/app/components/share/screenBrand.ts');
  assert.match(frame, /drawBackground\(ctx, \{ id: 'story', width: W, height: layout\.height \} as ShareSize, \{ kind: 'night' \}\)/);
  assert.match(frame, /ctx\.roundRect\(item\.x, item\.y, item\.width, item\.height, radius\); ctx\.clip\(\);/);
  assert.match(frame, /const DRAW: Record<ScreenBrandKind, typeof drawSheet> = \{ sheet: drawSheet, tab: drawTab, signature: drawSignature \};/);
  // Its own picker in the composer, kept in the look apart from the summary's branding.
  assert.match(composer, /data-testid="share-screen-brand"/);
  assert.match(composer, /brand=\{\{ kind: look\.screenBrand \?\? DEFAULT_SCREEN_BRAND, club: summaryData\.brand \}\}\s*brandPicker=\{screenBrandPicker\}/);
  assert.match(composer, /screenBrand: SCREEN_BRANDS\.includes\(raw\.screenBrand as ScreenBrandKind\)/);
  // The athlete's cards are taken sharper and, from a desktop, at a narrower width; the branding redraws without a new capture.
  assert.match(cards, /captureCardCanvases\(picked, SCREEN_SHARE_RATIO, SCREEN_SHARE_CARD_WIDTH\)/);
  assert.match(cards, /renderScreenShare\(cards, \{ title, dateText, brand: \{ kind: brandKind, club \} \}\)/);
  // Only the athlete's composer passes a branding; the coach's capture of the athlete's page stays the plain stack.
  assert.doesNotMatch(read('src/app/components/workouts/AthleteScreenCapture.tsx'), /brand=/);
  assert.match(cards, /if \(source\) setBlob\(await source\.capture\(picked\)\);/);
});

// Owner 2026-12-15: "shouldn't there also be a card with the score?" — the workout score card was not on the list.
test('the workout score card can be shared from the screen, first, without its info buttons', async () => {
  const { SCREEN_CARDS } = await import('./screenCards.ts');
  assert.deepEqual(SCREEN_CARDS[0], { key: 'score', label: 'Workout score', selector: '[data-testid="review-summary"]' });
  const score = read('src/app/components/workouts/review/ReviewSummaryCard.tsx');
  assert.match(score, /data-testid="review-summary"/);
  assert.match(score, /data-testid=\{testId\}\s*\/\* Not part of a shared image of the card \(cards from the screen\)\. \*\/\s*data-capture-skip="true"/);
  // Owner, the same day: "take the segments off the image too" — the "4 of 5 segments in range" line stays on screen only.
  for (const id of ['score-info-text', 'pillar-info-text', 'review-sentence']) assert.match(score, new RegExp(`data-testid="${id}" data-capture-skip="true"`), id);
});

test('controls, hints and the picked segment stay out of a card image', () => {
  assert.match(read('src/styles/glass.css'), /\[data-capturing='true'\] \[data-capture-skip='true'\] \{ display: none !important; \}/);
  const profile = read('src/app/components/workouts/review/ExecutionProfile.tsx');
  for (const id of ['execution-hint', 'execution-options']) assert.match(profile, new RegExp(`data-testid="${id}" data-capture-skip="true"`), id);
  assert.match(profile, /<div className="contents" data-capture-skip="true">\s*\{model \? \(\s*<SegmentPanel/);
  const route = read('src/app/components/workouts/WorkoutRouteData.tsx');
  for (const id of ['route-data-controls', 'route-data-readout']) assert.match(route, new RegExp(`data-testid="${id}" data-capture-skip="true"`), id);
  assert.match(route, /<p id=\{hintId\} data-capture-skip="true"/);
});

// Owner 2026-12-15: "a share does not need to say how many segments were on target, and no strange circles".
test('the share images do not count reps on target and draw no row of dots', () => {
  assert.doesNotMatch(composer, /in range', \{ count: main\.inRange/);
  assert.doesNotMatch(renderer, /data\.labels\.inRange/);
  assert.doesNotMatch(renderer, /One dot per rep/);
  // The main part's image has no colour legend left to explain; the reps page keeps faster / slower for its paces.
  const main = renderer.slice(renderer.indexOf('function drawMain('), renderer.indexOf('function pageNumber('));
  assert.doesNotMatch(main, /toneLegend\(ctx, data, \(left \+ right\)/);
  assert.match(renderer, /toneLegend\(ctx, data, W \/ 2, legendY, 24\);/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { carouselImages, REPS_ONE_COLUMN_MAX, SUMMARY_BRANDS } from './summaryCardRender.ts';
import { SCREEN_MAX_HEIGHT, SCREEN_MIN_HEIGHT, screenLayout } from './screenBrand.ts';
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

// Owner 2026-12-15: the plain stack of cards on the page colour "does not look good enough".
test('cards from the screen are framed on the night ground under the title, one width, with the picked branding', () => {
  const sizes = [{ width: 1074, height: 1500 }, { width: 1074, height: 900 }];
  for (const brand of SUMMARY_BRANDS) {
    const layout = screenLayout(brand, sizes);
    // Every card is laid 960 wide (60 on each side), in order, with a gap; never shorter than a 4:5 post.
    assert.ok(layout.items.every((item) => item.x === 60 && item.width === 960), brand);
    assert.ok(layout.items[1].y > layout.items[0].y + layout.items[0].height, brand);
    assert.ok(layout.height >= SCREEN_MIN_HEIGHT, brand);
    assert.ok(layout.items[0].y > layout.top, `${brand}: the title is above the cards`);
  }
  // A small card sits in the middle of a 4:5 post.
  const short = screenLayout('disc', [{ width: 1074, height: 300 }]);
  assert.equal(short.height, SCREEN_MIN_HEIGHT);
  assert.ok(short.top > 80);
  // The whole page shrinks to the tallest canvas a browser draws.
  const tall = screenLayout('giant', [{ width: 1074, height: 40000 }]);
  assert.ok(tall.height <= SCREEN_MAX_HEIGHT && tall.items[0].width < 960);
  // The crest and the bib take room above the title; the sticker and the giant seal sit beside it.
  const firstCard = (brand: (typeof SUMMARY_BRANDS)[number]) => screenLayout(brand, sizes).items[0].y;
  assert.ok(firstCard('crest') > firstCard('bib') && firstCard('bib') > firstCard('disc'));
  assert.equal(firstCard('disc'), firstCard('giant'));
  assert.ok(screenLayout('giant', sizes).height > screenLayout('disc', sizes).height, 'the giant seal writes the name at the foot');
  const frame = read('src/app/components/share/screenBrand.ts');
  assert.match(frame, /drawBackground\(ctx, \{ id: 'story', width: W, height: H \} as ShareSize, \{ kind: 'night' \}\)/);
  assert.match(frame, /ctx\.roundRect\(item\.x, item\.y, item\.width, item\.height, radius\); ctx\.clip\(\);/);
  // The athlete's cards are taken sharper and, from a desktop, at a narrower width; the branding redraws without a new capture.
  assert.match(cards, /captureCardCanvases\(picked, SCREEN_SHARE_RATIO, SCREEN_SHARE_CARD_WIDTH\)/);
  assert.match(cards, /renderScreenShare\(cards, \{ title, dateText, brand: \{ kind: brandKind, club \} \}\)/);
  // Only the athlete's composer passes a branding; the coach's capture of the athlete's page stays the plain stack.
  assert.doesNotMatch(read('src/app/components/workouts/AthleteScreenCapture.tsx'), /brand=/);
  assert.match(cards, /if \(source\) setBlob\(await source\.capture\(picked\)\);/);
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

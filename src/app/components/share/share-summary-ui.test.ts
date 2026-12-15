import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const composer = read('src/app/components/share/ShareComposer.tsx');
const renderer = read('src/app/components/share/summaryCardRender.ts');

// Owner 2026-12-11 (sketch 7oCaH2gF…): the share card's title of a 196-character code shrank to a hairline, and the
// main part of 21 reps came out as a 1744×2672 screenshot of the table, unreadable in a story.
// Owner 2026-12-11 after release #614: the structure strip and the route belong only in the shared image, and the
// "planned 26.00" under the distance is not relevant. The page card keeps distance, time, pace and HR.
test('the run summary card on the page has no strip, no route and no planned value', () => {
  const card = read('src/app/components/share/RunSummaryCard.tsx');
  assert.doesNotMatch(card, /run-summary-strip|run-summary-route|projectRoute|<svg/);
  assert.doesNotMatch(card, /planned(Km|Seconds)|t\('planned value'\)|t\('of'\)/);
  for (const key of ['time', 'pace', 'hr']) assert.match(card, new RegExp(`key: '${key}'`));
  assert.doesNotMatch(read('src/app/screens/WorkoutDetails.tsx'), /<RunSummaryCard[^>]*\b(strip|route|plannedKm)=/);
});

test('the share sheet opens on the run summary, on the night background, in a story', () => {
  assert.match(composer, /useState<ShareMode>\('summary'\)/);
  assert.match(composer, /useState<BgKind>\('night'\)/);
  assert.match(composer, /useState<ShareFormat>\('story'\)/);
});

// Owner 2026-12-11 (sketch 659upLcN…): the map is a layer, not a mode; summary / main part / carousel / from the screen.
test('what to share: summary, the main part, carousel, from the screen; the map is a layer', () => {
  for (const label of ["t('Summary')", "t('The main part')", "t('Carousel')", "t('From the screen')"]) assert.ok(composer.includes(label), label);
  assert.doesNotMatch(composer, /value: 'card', label: t\('Map'\)/);
  // The main part and the carousel only for a run with a main part of two reps or more.
  assert.match(composer, /canMain \? \[\{ value: 'main'/);
  assert.match(composer, /canMain \? \[\{ value: 'carousel'/);
});

test('the formats are a story, a 4:5 post and a sticker (summary only); no square; a carousel is always a post', () => {
  assert.match(composer, /value: 'story' as const/);
  assert.match(composer, /value: 'post' as const/);
  assert.match(composer, /mode === 'summary' \? \[\{ value: 'sticker' as const/);
  assert.doesNotMatch(composer, /Square 1:1|'square'/);
  assert.match(composer, /mode === 'carousel' \|\| format === 'post' \? SHARE_SIZES\.post/);
  // A sticker is cropped to its content, in the preview and in the shared file.
  assert.match(renderer, /if \(o\.look\?\.sticker\) \{[\s\S]*contentBox\(ctx/);
});

// Owner 2026-12-11 on the shared summary: no workout score, the X over the chips, the title's bracket jumping to the front.
test('no workout score on any shared image', () => {
  assert.doesNotMatch(renderer, /function ring\(|data\.score|labels\.score/);
  assert.doesNotMatch(composer, /scorePercent|Workout score/);
});

test('the close button no longer sits on the chips, and the chips are one scrolling row', () => {
  assert.match(composer, /<DialogTitle className="flex min-h-11 items-center pe-12">/);
  assert.match(composer, /className="g-share-modes flex-nowrap overflow-x-auto \[&_\.g-choice\]:shrink-0 \[&_\.g-choice\]:whitespace-nowrap"/);
});

test('a Latin title is drawn left to right so its closing bracket stays at the end', () => {
  assert.ok(renderer.includes(String.raw`const titleDir = (value: string): 'ltr' | 'rtl' => (/[֐-׿]/.test(value) ? 'rtl' : 'ltr');`));
  assert.match(renderer, /dir: titleDir\(data\.title\)/);
});

test('the summary title and big number are centred on the brand axis; the main-part pages keep their right heading', () => {
  assert.match(renderer, /header\(ctx, \{ \.\.\.data, title, subtitle: '' \}, \(left \+ right\) \/ 2, y \+ Math\.round\(SUMMARY_TITLE_SIZE \* 0\.87 \* k\), pw - inner \* 2 - \(bib \? 60 : 0\), k, 'center', SUMMARY_TITLE_SIZE\);/);
  // Beside the corner sticker the name is centred in what is left of its band. Every other header call (main
  // part, chart pages) keeps the right-aligned default.
  assert.equal((renderer.match(/header\(ctx, [^\n]*'center'/g) ?? []).length, 2);
  assert.match(renderer, /align: 'center' \| 'right' = 'right'/);
  assert.match(renderer, /const numRight = Math\.round\(\(left \+ right\) \/ 2 \+ groupW \/ 2\);/);
  assert.doesNotMatch(renderer, /tx\(ctx, heroStat\.value, right,/);
});

// Owner 2026-12-14, two athletes' stories (sketch 8vNnj841…): on a bright sky the transparent summary sank into the
// photo, the club name sat half a photo below the numbers, and on a card shrunk to 40% the name and the legend
// could not be read.
test('the summary reads on a story: larger name and legend, a glow on a transparent image', () => {
  assert.match(renderer, /export const SUMMARY_TITLE_SIZE = 58;/);
  assert.match(renderer, /export const SUMMARY_LEGEND_SIZE = 38;/);
  assert.match(renderer, /export const SUMMARY_DISC_SIZE = 230;/);
  assert.match(renderer, /halo = !dark && \(sticker \|\| o\.background\.kind === 'transparent'\);/);
  // The old brand line (28px at 78%, pinned to the foot of the image) is gone from the summary images.
  assert.doesNotMatch(renderer, /drawBrand\(/);
  const lockup = read('src/app/components/share/shareCardRender.ts');
  assert.match(lockup, /else drawSeal\(ctx, x, top, h, color\);/);
});

// Owner 2026-12-15, after two rounds of branding sketches: "let people pick, all four go in". A thin outline seal
// under the numbers had no presence, so each branding is a solid mark or a part of the card.
test('four brandings of the summary, the sharer picks one and it is remembered; the sticker is the default', () => {
  assert.match(renderer, /SUMMARY_BRANDS: ReadonlyArray<SummaryBrand> = \['disc', 'crest', 'bib', 'giant'\]/);
  assert.match(renderer, /DEFAULT_SUMMARY_BRAND: SummaryBrand = 'disc'/);
  assert.match(composer, /options=\{SUMMARY_BRANDS\.map\(\(brand\) => \(\{ value: brand, label: t\(BRAND_LABEL\[brand\]\) \}\)\)\}/);
  assert.match(composer, /brand: SUMMARY_BRANDS\.includes\(raw\.brand as SummaryBrand\) \? raw\.brand as SummaryBrand : DEFAULT_SUMMARY_BRAND/);
  // No image draws the thin outline lockup any more: each one carries the picked branding in its own layout.
  assert.match(renderer, /if \(image\.kind === 'summary'\) drawSummary\(ctx, o, solid\);/);
  assert.equal((renderer.match(/drawBrandLockup\(/g) ?? []).length, 0);
  // With the card off there is nothing for a crest or a bib to sit on: the sticker stands in.
  assert.match(renderer, /cardOn \|\| \(picked === 'giant' && !transparent\) \? picked : 'disc'/);
  // A bib is paper: dark ink, no glow, and it always carries its big number.
  assert.match(renderer, /if \(bib\) \{ dark = true;/);
  assert.match(renderer, /look\.style === 'row' && !bib \? null/);
  const marks = read('src/app/components/share/brandMarks.ts');
  // A club with its own logo gets the logo on every branding; the seal is only the fallback.
  assert.equal((marks.match(/hasLogo\(brand\)\) \{/g) ?? []).length, 2);
  for (const key of ['Branding', 'Brand sticker', 'Brand crest', 'Brand bib', 'Brand giant seal']) assert.match(read('src/app/i18n/he/share.ts'), new RegExp(`'?${key}'?: '`), key);
});

test('the map can sit behind the numbers, over the photo or colour, faded, with the card centred', () => {
  assert.match(renderer, /mapPlace\?: 'top' \| 'behind';/);
  assert.match(renderer, /const behind = look\.mapPlace === 'behind' && cardOn;/);
  assert.match(renderer, /'#d9b8ff', solid \|\| dark, behind \? 0\.32 : 1\)/);
  assert.match(renderer, /if \(!traced \|\| behind\) \{/);
  // The background is drawn before the summary, so a photo or colour stays under the map.
  const draw = renderer.slice(renderer.indexOf('export function drawSummaryImage('));
  assert.ok(draw.indexOf('drawBackground(') < draw.indexOf('drawSummary('));
  assert.match(composer, /mapPlace: raw\.mapPlace === 'behind' \? 'behind' : 'top'/);
  assert.match(composer, /layer === 'map' && look\.layers\.map && look\.layers\.card \?/);
  assert.match(composer, /value: 'behind', label: t\('Map behind the numbers'\)/);
});

test('map, card, strip and title are separate layers (no date, owner 2026-12-11); the map and the card are never both off', () => {
  assert.match(renderer, /SUMMARY_LAYERS: ReadonlyArray<SummaryLayer> = \['map', 'card', 'strip', 'title'\]/);
  assert.doesNotMatch(renderer, /L\.date/);
  assert.match(composer, /layers: Object\.fromEntries\(SUMMARY_LAYERS\.map/);
  assert.match(composer, /if \(!layers\.map && !layers\.card\) return current;/);
  assert.match(renderer, /L\.map && hasTrace\(data\)/);
});

test('the numbers to pick: distance, time, avg pace, avg HR, main-part pace — up to four, in one fixed order', () => {
  assert.match(renderer, /SUMMARY_STAT_KEYS: ReadonlyArray<SummaryStatKey> = \['distance', 'time', 'pace', 'hr', 'mainPace'\]/);
  assert.match(renderer, /SUMMARY_STATS_MAX = 4/);
  assert.match(renderer, /SUMMARY_STAT_KEYS\s*\.filter\(\(key\) => look\.stats\.includes\(key\)\)/);
});

// "The numbers should not climb on each other and should be sized to the numbers" (owner 2026-12-11).
test('a row of numbers shares one font size that fits its widest value, in equal columns', () => {
  assert.match(renderer, /function rowSize\(/);
  assert.match(renderer, /const valueSize = rowSize\(ctx, stats\.map\(\(s\) => s\.value\), base, col - 36, 700\);/);
  assert.match(renderer, /tx\(ctx, stat\.value, cx, valueY, \{ size: valueSize, weight: 700, align: 'center'/);
});

test('four styles, light or dark text, and the layout is remembered', () => {
  assert.match(renderer, /SUMMARY_STYLES: ReadonlyArray<SummaryStyle> = \['card', 'minimal', 'row', 'big'\]/);
  assert.match(composer, /value: 'light', label: t\('White text'\)[\s\S]*value: 'dark', label: t\('Dark text'\)/);
  assert.match(composer, /localStorage\.setItem\(LOOK_KEY, JSON\.stringify\(look\)\)/);
});

test('the shared images name the workout by its short code and read the main part by groups', () => {
  assert.match(composer, /title: shareTitle\(title, main\)/);
  // The pace on the image is Garmin's avgPace, like the run page.
  assert.match(composer, /formatSharePace\(workout\.avgPace\)/);
  assert.match(renderer, /function drawGroupTable/);
  // The main part is drawn as the app's strip, never as the old bar chart of paces (owner 2026-12-15).
  assert.doesNotMatch(renderer, /function drawRepsChart/);
  assert.match(renderer, /drawStrip\(ctx, data\.strip\.filter\(\(bar\) => bar\.part === 'main'\)/);
  assert.equal((renderer.match(/drawMainStrip\(ctx, data,/g) ?? []).length, 2);
  // Every coloured mark has its legend on the image.
  assert.match(renderer, /data\.labels\.faster[\s\S]*data\.labels\.slower[\s\S]*data\.labels\.inRange/);
});

test('a carousel shares all its images at once', () => {
  assert.match(composer, /navigator\.share\(\{ files, title \}\)/);
});

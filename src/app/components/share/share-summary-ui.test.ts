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
  assert.match(composer, /useState<ShareSizeId>\('story'\)/);
});

test('what to share: summary, the main part, map, carousel, from the screen', () => {
  for (const label of ["t('Summary')", "t('The main part')", "t('Map')", "t('Carousel')", "t('From the screen')"]) assert.ok(composer.includes(label), label);
  // The main part and the carousel only for a run with a main part of two reps or more.
  assert.match(composer, /canMain \? \[\{ value: 'main'/);
  assert.match(composer, /canMain \? \[\{ value: 'carousel'/);
});

test('the formats are a story and a 4:5 post; the 1:1 square is gone; a carousel is always a post', () => {
  assert.match(composer, /\(\['story', 'post'\] as const\)/);
  assert.doesNotMatch(composer, /Square 1:1|'square'/);
  assert.match(composer, /mode === 'carousel' \? SHARE_SIZES\.post/);
});

test('the shared images name the workout by its short code and read the main part by groups', () => {
  assert.match(composer, /title: shareTitle\(title, main\)/);
  // The pace on the image is Garmin's avgPace, like the run page.
  assert.match(composer, /formatSharePace\(workout\.avgPace\)/);
  assert.match(renderer, /function drawGroupTable/);
  assert.match(renderer, /function drawRepsChart/);
  // Every coloured mark has its legend on the image.
  assert.match(renderer, /data\.labels\.faster[\s\S]*data\.labels\.slower[\s\S]*data\.labels\.inRange/);
});

test('a carousel shares all its images at once', () => {
  assert.match(composer, /navigator\.share\(\{ files, title \}\)/);
});

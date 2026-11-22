import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const screen = read('src/app/screens/Progress.tsx');
const card = (name: string) => read(`src/app/components/progress/${name}.tsx`);

test('Progress is one screen with a period control (week, month, 3 months, half year, year), no tabs', () => {
  const text = read('src/app/utils/progressText.ts');
  assert.match(text, /\{ value: 'week', label: tk\('Week'\) \},\s*\{ value: 'month', label: tk\('Month'\) \},\s*\{ value: 'quarter', label: tk\('3 months'\) \},\s*\{ value: 'half', label: tk\('Half year'\) \},\s*\{ value: 'year', label: tk\('Year'\) \},/);
  assert.match(screen, /<SegmentedControl[\s\S]*?ariaLabel=\{t\('Period'\)\}/);
  assert.match(screen, /parseProgressPeriod\(params\.get\('period'\)\)/);
  assert.doesNotMatch(screen, /ProgressTabs|WeeklyTab|FitnessTab|params\.get\('tab'\)/);
});

test('the cards answer one question each, in two columns on desktop', () => {
  assert.match(screen, /lg:grid-cols-2/);
  for (const name of ['PeriodHeroCard', 'CumulativeCard', 'VolumeCard', 'PaceTrendCard', 'IntensityCard', 'CompareCard']) {
    assert.match(screen, new RegExp(`<${name} `), `${name} is on the screen`);
  }
  // Fitness and freshness is the athlete's own data; a coach never sees it here.
  assert.match(screen, /\{isAthlete \? <FormCard \/> : null\}/);
  assert.doesNotMatch(screen, /PersonalBest|Records/);
});

test('Progress retries a failed load and shows skeletons while loading', () => {
  assert.match(screen, /<GlassErrorState[\s\S]*?onRetry=\{\(\) => setReloadKey\(\(key\) => key \+ 1\)\}/);
  assert.match(screen, /data-testid="progress-skeleton"/);
  assert.match(screen, /runs === null\) \{\s*content = <Skeleton \/>;/);
  assert.match(screen, /toApiError\(err\)\.message/);
});

test('a smaller total than the period before is neutral, never red, and carries words not only colour', () => {
  const hero = card('PeriodHeroCard');
  assert.match(hero, /t\('\{km\} km more \{same\}'/);
  assert.match(hero, /t\('\{km\} km less \{same\}'/);
  assert.doesNotMatch(hero, /text-red-\d+|g-tone-bad|g-bad|--g-bad/);
});

test('card actions are purple chevron links in the bottom corner', () => {
  const parts = card('ProgressCardParts');
  assert.match(parts, /<div className="-mb-2 flex justify-end">\s*<CardHeaderAction to=\{to\}>/);
  assert.match(card('VolumeCard'), /<ProgressCardLink to="\/workouts">/);
  assert.match(card('CompareCard'), /<ProgressCardLink to=\{href\}>/);
  assert.match(card('CompareCard'), /compareHref\(\[pair\.previous\.activityId, pair\.latest\.activityId\]\)/);
});

test('the pace trend kind is a labelled group of toggle chips with 44px targets', () => {
  const pace = card('PaceTrendCard');
  assert.match(pace, /role="group" aria-label=\{t\('Kind of run'\)\}/);
  assert.match(pace, /aria-pressed=\{item\.value === kind\}/);
  assert.match(pace, /min-h-11/);
});

test('athlete wording follows the stored gender, with the "/ת" form only when it is unknown', () => {
  for (const name of ['VolumeCard', 'PaceTrendCard', 'IntensityCard', 'CompareCard']) {
    assert.match(card(name), /byGender\(gender, \{/, `${name} uses byGender`);
  }
  const he = read('src/app/i18n/he/progress.ts');
  assert.match(he, /'Am I improving\? \(male\)': 'האם אני משתפר\?'/);
  assert.match(he, /'Am I improving\? \(female\)': 'האם אני משתפרת\?'/);
  assert.match(he, /'Am I improving\?': 'האם אני משתפר\/ת\?'/);
});

test('charts are readable without a pointer: keyboard focus, a readout and a text label', () => {
  const charts = card('ProgressCharts');
  assert.match(charts, /tabIndex=\{0\}/);
  assert.match(charts, /ArrowLeft|ArrowRight/);
  assert.match(charts, /role="img"|aria-label=\{ariaLabel\}/);
  // Tailwind v4 "outline-none" sets the style to none, so a focus ring needs its style back.
  assert.match(charts, /focus-visible:outline-2 focus-visible:outline-solid/);
  assert.match(card('FormCard'), /focus-visible:outline-2 focus-visible:outline-solid/);
});

test('Hebrew labels inside a chart keep their own direction, and pace axes have round ticks', () => {
  const charts = card('ProgressCharts');
  assert.match(charts, /const isolate = \(text: string\) => `\\u2068\$\{text\}\\u2069`;/);
  assert.match(charts, /\{isolate\(label\.text\)\}/);
  assert.match(charts, /\{isolate\(marker\.label\)\}/);
  for (const name of ['PaceTrendCard', 'CompareCard']) {
    assert.match(card(name), /const axis = paceAxis\(paces\);/, `${name} uses paceAxis`);
    assert.match(card(name), /domain=\{axis\}/, `${name} passes the round axis`);
  }
});

test('no Hebrew text uses the non-word "נרץ" / "נרצו" / "נרצה" anywhere in the app', () => {
  const dir = resolve(process.cwd(), 'src/app/i18n/he');
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.ts'))) {
    assert.doesNotMatch(read(`src/app/i18n/he/${file}`), /נרץ|נרצו|נרצה|נרצים/, file);
  }
});

test('the old "נרצו" wording is gone', () => {
  assert.doesNotMatch(read('src/app/i18n/he/week.ts'), /נרצו/);
  assert.doesNotMatch(read('src/app/i18n/he/progress.ts'), /נרצו/);
});

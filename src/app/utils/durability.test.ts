import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { DurabilityRunDto } from '../api/durability-contracts';
import { setLang } from '../i18n/i18n.ts';
import {
  clockFromMinutes,
  dayMonth,
  decouplingBand,
  durabilityRunLabel,
  durationWords,
  excessText,
  expectedHr,
  freshLineExamples,
  heldChipText,
  runExplanations,
  trendExplanations,
} from './durability.ts';

const strip = (text: string) => text.replace(/[⁦-⁩]/g, '');

test.before(() => setLang('he'));
test.after(() => setLang('en'));

const run = (over: Partial<DurabilityRunDto> = {}): DurabilityRunDto => ({
  activityId: '1',
  date: '2026-12-11',
  workoutName: 'FRTK·34.8K',
  planned: true,
  status: 'ok',
  movingMinutes: 134.5,
  distanceKm: 34.8,
  heldMinutes: 105,
  breakKm: 28.1,
  workEndMinutes: 115,
  decouplingPct: 3.5,
  endExcessBpm: 7,
  lowestEfficiencyPct: 94,
  half1: { paceSecondsPerKm: 228, hr: 148, expectedHr: 149 },
  half2: { paceSecondsPerKm: 210, hr: 162, expectedHr: 158 },
  tail: { paceSecondsPerKm: 218, hr: 162, expectedHr: 155 },
  windows: [
    { minute: 2.5, paceSecondsPerKm: 300, hr: 120, expectedHr: 122, efficiencyPct: 102, excluded: 'warmup' },
    { minute: 102.5, paceSecondsPerKm: 215, hr: 156, expectedHr: 156, efficiencyPct: 100, excluded: null },
    { minute: 107.5, paceSecondsPerKm: 215, hr: 163, expectedHr: 156, efficiencyPct: 94, excluded: null },
  ],
  ...over,
});

test('times read as a clock, with the unit in words', () => {
  assert.equal(clockFromMinutes(105), '1:45');
  assert.equal(clockFromMinutes(40), '0:40');
  assert.equal(strip(durationWords(105)), '1:45 שעות');
  assert.equal(durationWords(40), '40 דקות');
  assert.equal(dayMonth('2026-12-11'), '11/12');
});

test('the chip says where the heart stopped holding, or that it held to the end', () => {
  assert.equal(strip(heldChipText(run())), 'יציב עד 1:45 · ק"מ 28.1');
  assert.equal(heldChipText(run({ heldMinutes: null, breakKm: null })), 'יציב עד הסוף');
});

test('an unplanned run is labelled "לא מתוכנן", never by the watch name', () => {
  assert.equal(durabilityRunLabel(run({ planned: false, workoutName: '' })), 'לא מתוכנן');
  assert.equal(durabilityRunLabel(run()), 'FRTK·34.8K');
});

test('decoupling bands: under 5 good, 5 to 10 fair, above 10 high', () => {
  assert.equal(decouplingBand(3.5), 'good');
  assert.equal(decouplingBand(7.4), 'fair');
  assert.equal(decouplingBand(12), 'high');
  assert.equal(strip(excessText(7)), '+7');
  assert.equal(strip(excessText(-2)), '−2');
});

test('every element of the run card has an explanation with an example from this run', () => {
  const items = runExplanations(run(), { breakBelowPct: 95 });
  assert.deepEqual(items.map((item) => item.n), [1, 2, 3, 4, 5]);
  for (const item of items) {
    assert.ok(item.title && item.body && item.example, `element ${item.n} has a title, a body and an example`);
  }
  assert.match(strip(items[0].example), /אחרי 1:45 שעות, בק"מ 28\.1/);
  assert.match(strip(items[2].example), /קצב 3:48, דופק 148.*קצב 3:30, דופק 162.*בערך 158.*3\.5%, טוב/);
  assert.match(strip(items[3].example), /קצב היה 3:38 עם דופק 162.*בערך 155.*\+7 פעימות/);
  assert.match(strip(items[4].example), /94% = .*6% יותר קשה/);
});

test('a run that held to the end says so in the example', () => {
  const items = runExplanations(run({ heldMinutes: null, breakKm: null, lowestEfficiencyPct: 100.2 }), { breakBelowPct: 95 });
  assert.match(strip(items[0].example), /לאורך כל החלק שנמדד, 1:55 שעות/);
  assert.match(strip(items[1].example), /לא ירד מתחת ל-100%/);
});

test('the personal table names what three paces cost when fresh', () => {
  const line = { interceptBpm: 36.3, slopeBpmPerMps: 25.63, windowCount: 56, sdBpm: 5 };
  assert.deepEqual(freshLineExamples(line), [{ pace: '5:00', hr: 122 }, { pace: '4:00', hr: 143 }, { pace: '3:30', hr: 158 }]);
  assert.equal(expectedHr(line, 210), 158);
});

test('the trend explanations compare the first and the last long run', () => {
  const first = run({ activityId: 'a', date: '2026-10-23', heldMinutes: 40 });
  const last = run({ activityId: 'b', date: '2026-12-11', decouplingPct: 7.4 });
  const items = trendExplanations([first, last]);
  assert.match(strip(items[0].example), /ב-23\/10 הסגול נמשך 40 דקות\. ב-11\/12 הוא נמשך 1:45 שעות/);
  assert.match(strip(items[1].example), /מעל 5%: 11\/12/);
});

test('the durability cards exist only on the coach side', () => {
  const page = readFileSync('src/app/screens/WorkoutDetails.tsx', 'utf8');
  assert.match(page, /useRunDurability\(!isAthlete/);
  assert.match(page, /\{!isAthlete && durabilityCardShown\(durability\) \? <DurabilityRunCard/);
  for (const file of ['src/app/screens/Home.tsx', 'src/app/screens/Progress.tsx', 'src/app/screens/Workouts.tsx']) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /Durability/, `${file} must not show durability to the athlete`);
  }
});

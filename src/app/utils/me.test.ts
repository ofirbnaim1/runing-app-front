import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteTrainingProfileDto, PersonalRecordSetDto } from '../api/contracts';
import * as i18n from '../i18n/i18n.ts';
import {
  buildPersonalBestTiles,
  compactPace,
  deriveTrainingPaces,
  formatMonthYear,
  formatRaceTime,
  hasUnseenWhatsNew,
  joinLabels,
  markGenderAsked,
  markWhatsNewSeen,
  normalizeGender,
  runnerSectionTitle,
  shouldAskGender,
  wasGenderAsked,
} from './me.ts';

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}

test('the runner section title follows the gender, with a neutral fallback', () => {
  i18n.setLang('he');
  try {
    assert.equal(runnerSectionTitle('male'), 'אני כרץ');
    assert.equal(runnerSectionTitle('female'), 'אני כרצה');
    for (const unknown of ['', undefined, null, 'other', 'MALE']) assert.equal(runnerSectionTitle(unknown), 'אני והריצה');
  } finally {
    i18n.setLang('en');
  }
});

test('normalizeGender keeps only male and female', () => {
  assert.equal(normalizeGender('male'), 'male');
  assert.equal(normalizeGender('female'), 'female');
  assert.equal(normalizeGender(''), '');
  assert.equal(normalizeGender(null), '');
  assert.equal(normalizeGender(undefined), '');
  assert.equal(normalizeGender('x'), '');
});

test('month and year, and race times, read the way a runner writes them', () => {
  assert.equal(formatMonthYear('2026-03-14'), '3.2026');
  assert.equal(formatMonthYear('2026-12-01'), '12.2026');
  assert.equal(formatMonthYear(''), '');
  assert.equal(formatMonthYear('garbage'), '');
  assert.equal(formatRaceTime(1300), '21:40');
  assert.equal(formatRaceTime(6150), '1:42:30');
  assert.equal(formatRaceTime(0), '');
  assert.equal(formatRaceTime(null), '');
});

test('personal best tiles: one per distance, a record wins over the legacy best, approval status is kept', () => {
  const entry = (timeSeconds: number | null, date = '', approvalStatus: '' | 'pending' | 'rejected' = '') => ({ timeSeconds, date, eventLocation: '', notes: '', approvalStatus });
  const records: PersonalRecordSetDto = {
    fiveKm: entry(1300, '2026-03-14'),
    tenKm: entry(null),
    halfMarathon: entry(6150, '2026-02-01', 'pending'),
    marathon: entry(null),
  };
  const tiles = buildPersonalBestTiles(records, { fiveKm: 9999, tenKm: 2710, halfMarathon: null, marathon: null });
  assert.deepEqual(tiles.map((tile) => tile.key), ['fiveKm', 'tenKm', 'halfMarathon', 'marathon']);
  assert.deepEqual(tiles.map((tile) => tile.time), ['21:40', '45:10', '1:42:30', '']);
  assert.deepEqual(tiles.map((tile) => tile.date), ['3.2026', '', '2.2026', '']);
  assert.deepEqual(tiles.map((tile) => tile.status), ['', '', 'pending', '']);
  assert.equal(buildPersonalBestTiles(null, null).every((tile) => tile.time === ''), true);
});

test('training paces: Easy = E, Medium = M, Fast = T; the profile threshold pace wins over the table', () => {
  const training: AthleteTrainingProfileDto = {
    paceTable: [
      { code: 'E', name: 'Easy', display: '5:10-5:40' },
      { code: 'M', name: 'Marathon', paceSecondsPerKm: 285 },
      { code: 'T', name: 'Threshold', paceSecondsPerKm: 252 },
      { code: 'I', name: 'Interval', paceSecondsPerKm: 230 },
    ],
  };
  const paces = deriveTrainingPaces(255, training);
  assert.equal(paces.threshold, '4:15');
  assert.equal(paces.easy, '5:10–5:40');
  assert.equal(paces.medium, '4:45');
  assert.equal(paces.fast, '4:12');
  // No threshold pace in the profile: the T row stands in for it.
  assert.equal(deriveTrainingPaces(null, training).threshold, '4:12');
  const empty = deriveTrainingPaces(null, null);
  assert.deepEqual([empty.threshold, empty.easy, empty.medium, empty.fast], ['', '', '', '']);
});

test('joinLabels writes a list the Hebrew way', () => {
  i18n.setLang('he');
  try {
    assert.equal(joinLabels(['בית', 'לוח', 'אני']), 'בית, לוח ואני');
    assert.equal(joinLabels(['בית', 'אני']), 'בית ואני');
    assert.equal(joinLabels(['אני']), 'אני');
    assert.equal(joinLabels([]), '');
  } finally {
    i18n.setLang('en');
  }
});

test('the what-is-new marker shows until it is opened once', () => {
  const storage = memoryStorage();
  assert.equal(hasUnseenWhatsNew(storage), true);
  markWhatsNewSeen(storage);
  assert.equal(hasUnseenWhatsNew(storage), false);
  // Blocked storage never throws; the marker just stays.
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(hasUnseenWhatsNew(blocked), true);
  assert.doesNotThrow(() => markWhatsNewSeen(blocked));
});

test('the gender question: athletes only, only when the server supports it and has no answer, once', () => {
  const storage = memoryStorage();
  assert.equal(shouldAskGender({ role: 'athlete', gender: '' }, storage, 'a@x.com'), true);
  assert.equal(shouldAskGender({ role: 'Athlete', gender: null }, storage, 'a@x.com'), true);
  // An older backend does not return the field: asking would lose the answer.
  assert.equal(shouldAskGender({ role: 'athlete' }, storage, 'a@x.com'), false);
  assert.equal(shouldAskGender({ role: 'athlete', gender: 'female' }, storage, 'a@x.com'), false);
  assert.equal(shouldAskGender({ role: 'coach', gender: '' }, storage, 'a@x.com'), false);
  assert.equal(shouldAskGender(null, storage, 'a@x.com'), false);
  assert.equal(wasGenderAsked('a@x.com', storage), false);
  markGenderAsked('a@x.com', storage);
  assert.equal(wasGenderAsked('a@x.com', storage), true);
  assert.equal(shouldAskGender({ role: 'athlete', gender: '' }, storage, 'a@x.com'), false);
  // Another person on the same device is still asked.
  assert.equal(shouldAskGender({ role: 'athlete', gender: '' }, storage, 'b@x.com'), true);
});

test('compactPace drops the unit and the leading zero and keeps a range readable', () => {
  assert.equal(compactPace('04:03-04:11/km'), '4:03–4:11');
  assert.equal(compactPace('5:25/ק"מ'), '5:25');
  assert.equal(compactPace('10:03'), '10:03');
  assert.equal(compactPace('—'), '—');
  assert.equal(compactPace(null), '');
});

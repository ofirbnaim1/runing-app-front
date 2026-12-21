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
  joinLabels,
  normalizeGender,
  runnerSectionTitle,
} from './me.ts';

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
    fifteenKm: entry(5000, '2026-04-01'),
    halfMarathon: entry(6150, '2026-02-01', 'pending'),
    marathon: entry(null),
  };
  const tiles = buildPersonalBestTiles(records, { fiveKm: 9999, tenKm: 2710, fifteenKm: null, halfMarathon: null, marathon: null });
  assert.deepEqual(tiles.map((tile) => tile.key), ['fiveKm', 'tenKm', 'fifteenKm', 'halfMarathon', 'marathon']);
  assert.deepEqual(tiles.map((tile) => tile.time), ['21:40', '45:10', '1:23:20', '1:42:30', '']);
  assert.deepEqual(tiles.map((tile) => tile.date), ['3.2026', '', '4.2026', '2.2026', '']);
  assert.deepEqual(tiles.map((tile) => tile.status), ['', '', '', 'pending', '']);
  assert.equal(buildPersonalBestTiles(null, null).every((tile) => tile.time === ''), true);
});

test('personal best tiles carry the average pace over the race distance (coach reads it under the time)', () => {
  const entry = (timeSeconds: number | null) => ({ timeSeconds, date: '', eventLocation: '', notes: '', approvalStatus: '' as const });
  const records: PersonalRecordSetDto = { fiveKm: entry(1300), tenKm: entry(null), fifteenKm: entry(null), halfMarathon: entry(6150), marathon: entry(10800) };
  const pace = Object.fromEntries(buildPersonalBestTiles(records, null).map((tile) => [tile.key, tile.paceSecondsPerKm === null ? null : Math.round(tile.paceSecondsPerKm)]));
  assert.deepEqual(pace, { fiveKm: 260, tenKm: null, fifteenKm: null, halfMarathon: 292, marathon: 256 });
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

test('compactPace drops the unit and the leading zero and keeps a range readable', () => {
  assert.equal(compactPace('04:03-04:11/km'), '4:03–4:11');
  assert.equal(compactPace('5:25/ק"מ'), '5:25');
  assert.equal(compactPace('10:03'), '10:03');
  assert.equal(compactPace('—'), '—');
  assert.equal(compactPace(null), '');
});

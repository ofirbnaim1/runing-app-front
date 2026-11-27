import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthMeDto, IntakeAnswersDto } from '../api/contracts';
import {
  birthDateText,
  improveGap,
  intakeAnswersToSave,
  latestResultSeconds,
  intakeOnboardingRequest,
  intakeScreenErrors,
  isBirthYearValid,
  isIntakeCardShown,
  isResultOld,
  mainSportOf,
  needsCareNotice,
  parseBirthDate,
  parseIntakeNumber,
  resultDrafts,
  setLongRunDay,
  setNoSport,
  toggleRunDay,
  toggleSport,
  typePaceText,
  type IntakeScreenContext,
} from './intake.ts';

const today = '2026-11-22';
const ctx = (extra: Partial<IntakeScreenContext> = {}): IntakeScreenContext => ({ today, hasResult: '', results: [], ...extra });
const auth = (intake: AuthMeDto['intake'], required = false) => ({ intake, onboarding: { required } } as Pick<AuthMeDto, 'intake' | 'onboarding'>);
const keys = (screen: number, answers: IntakeAnswersDto, context = ctx()) => Object.keys(intakeScreenErrors(screen, answers, context));

test('the Home card shows only when the coach asked for an update, never during the onboarding', () => {
  // An athlete from before the questionnaire (never sent, not asked) gets no card (2026-11-23).
  assert.equal(isIntakeCardShown(auth({ needed: true, requested: false } as AuthMeDto['intake'])), false);
  assert.equal(isIntakeCardShown(auth({ needed: false, requested: true } as AuthMeDto['intake'])), true);
  assert.equal(isIntakeCardShown(auth({ needed: false, requested: false } as AuthMeDto['intake'])), false);
  assert.equal(isIntakeCardShown(auth({ needed: true, requested: true } as AuthMeDto['intake'], true)), false);
  assert.equal(isIntakeCardShown(null), false);
});

test('a sport goes off → picked → ★ main → off, and "no sport" clears them', () => {
  let answers: IntakeAnswersDto = {};
  answers = toggleSport(answers, 'swimming');
  assert.deepEqual(answers.sports, ['swimming']);
  assert.equal(mainSportOf(answers), 'swimming', 'the only sport is the main one');
  answers = toggleSport(answers, 'football');
  assert.equal(mainSportOf(answers), null);
  answers = toggleSport(answers, 'football');
  assert.equal(answers.mainSport, 'football');
  answers = toggleSport(answers, 'football');
  assert.deepEqual(answers.sports, ['swimming']);
  assert.equal(answers.mainSport, null);
  answers = setNoSport(answers);
  assert.deepEqual(answers.sports, []);
  assert.equal(answers.noSport, true);
});

test('run days in order; the long-run day is one of them or "no preference" (council v6)', () => {
  let answers = toggleRunDay(toggleRunDay(toggleRunDay({}, 5), 0), 2);
  assert.deepEqual(answers.runDays, [0, 2, 5]);
  answers = setLongRunDay(answers, 5);
  assert.equal(answers.longRunDay, 5);
  assert.equal(answers.noLongRunPreference, false);
  answers = toggleRunDay(answers, 5);
  assert.equal(answers.longRunDay, null, 'the long run goes with its day');
  answers = setLongRunDay(answers, 'any');
  assert.equal(answers.noLongRunPreference, true);
});

test('every screen asks for its required answers only', () => {
  assert.deepEqual(keys(1, {}), ['birthSex', 'sleepHours'], 'city, occupation, height and weight are optional');
  assert.deepEqual(keys(1, { birthDate: '1990-07-10', birthYear: 1990, sex: 'female', sleepHours: '7-8' }), []);
  assert.deepEqual(keys(1, { birthYear: 1990, sex: 'female', sleepHours: '7-8' }), ['birthSex'], 'the year alone is not enough (birthday push)');
  assert.deepEqual(keys(2, {}), ['weeklySportHours', 'runDays', 'gymAccess']);
  assert.deepEqual(keys(2, { weeklySportHours: '3-5', runDays: [1, 3], gymAccess: false }), ['longRunDay'], 'the long-run day once days are picked');
  assert.deepEqual(keys(2, { weeklySportHours: '3-5', runDays: [1, 3], noLongRunPreference: true, gymAccess: false }), []);
  assert.deepEqual(keys(3, { sports: ['gym'] }), ['mainSportYears', 'ranBefore']);
  assert.deepEqual(keys(4, { ranLast3Months: true }), ['runsPerWeek', 'weeklyKm', 'consecutiveWeeks', 'hasResult']);
  assert.deepEqual(keys(4, { ranLast3Months: false }, ctx({ hasResult: 'yes', results: [{ distance: '5k', time: '25:00', timeSeconds: 1500, date: '2026-10-01' }] })), ['lastRan']);
  assert.deepEqual(keys(5, { painNow: 'none', injured: false, strength: true, shoesAge: 'lt3m' }), ['strengthFrequency']);
  assert.deepEqual(keys(5, { painNow: 'none', injured: true, strength: false, shoesAge: 'lt3m' }), ['injurySince']);
  assert.deepEqual(keys(5, { injured: false, strength: false, shoesAge: 'lt3m' }), ['painNow']);
  assert.deepEqual(keys(6, { goalKind: 'race', raceDistance: '10k', raceDate: '2026-11-01' }), ['raceDate'], 'a race in the past');
  assert.deepEqual(keys(6, { goalKind: 'race', raceDate: '2026-12-20' }), ['raceDistance']);
  assert.deepEqual(keys(6, { goalKind: 'race', raceDistance: 'other', raceDate: '2026-12-20' }), ['raceDistance'], '"other" needs the distance written');
  assert.deepEqual(keys(6, { goalKind: 'race', raceDistance: 'other', raceDistanceOther: '25 ק"מ', raceDate: '2026-12-20' }), []);
  assert.deepEqual(keys(6, { goalKind: 'health' }), []);
});

test('the birth year: from 1930 up to ten years ago', () => {
  assert.equal(isBirthYearValid(1990, today), true);
  assert.equal(isBirthYearValid(2016, today), true);
  assert.equal(isBirthYearValid(2017, today), false);
  assert.equal(isBirthYearValid(1929, today), false);
  assert.equal(intakeScreenErrors(1, { birthDate: '2020-01-01', sex: 'male', sleepHours: '7-8' }, ctx()).birthSex, 'The date of birth is not valid.');
});

test('the date of birth is typed day.month.year and kept as yyyy-MM-dd', () => {
  assert.equal(parseBirthDate('10.7.1990'), '1990-07-10');
  assert.equal(parseBirthDate(' 06/02/1992 '), '1992-02-06');
  assert.equal(parseBirthDate('29-2-2000'), '2000-02-29');
  assert.equal(parseBirthDate('29.2.2001'), null, 'not a real day');
  assert.equal(parseBirthDate('31.4.1990'), null);
  assert.equal(parseBirthDate('1990'), null, 'the year alone');
  assert.equal(parseBirthDate('10.07.90'), null, 'a two-digit year');
  assert.equal(birthDateText('1990-07-10'), '10.07.1990');
  assert.equal(birthDateText(null), '');
});

test('a result needs a distance, a time and a date that is not in the future', () => {
  const late = { distance: '10k' as const, time: '50:00', timeSeconds: 3000, date: '2026-12-01' };
  assert.ok(intakeScreenErrors(4, { ranLast3Months: false }, ctx({ hasResult: 'yes', results: [late] })).results);
  assert.equal(intakeScreenErrors(4, { ranLast3Months: false }, ctx({ hasResult: 'yes', results: [{ ...late, date: '2026-10-01' }] })).results, undefined);
});

test('without a result: the easy pace or "I don’t know", and the threshold question (council v6)', () => {
  const no = ctx({ hasResult: 'no' });
  const base: IntakeAnswersDto = { ranLast3Months: false, lastRan: '1-3y' };
  assert.deepEqual(keys(4, base, no), ['easyPace', 'threshold']);
  assert.deepEqual(keys(4, { ...base, easyPaceUnknown: true, thresholdKnown: false }, no), [], '"I don’t know" does not stop the athlete');
  assert.deepEqual(keys(4, { ...base, easyPaceSeconds: 375, thresholdKnown: true }, no), ['threshold'], 'a known threshold needs the pace');
  assert.deepEqual(keys(4, { ...base, easyPaceSeconds: 375, thresholdKnown: true, thresholdPaceSeconds: 290 }, no), []);
  assert.deepEqual(keys(4, { ...base, easyPaceSeconds: 60, thresholdKnown: false }, no), ['easyPace'], 'a typo is not a pace');
});

test('the measured max heart rate is optional, and in range when given', () => {
  const answers: IntakeAnswersDto = { ranLast3Months: false, lastRan: 'never' };
  const no = ctx({ hasResult: 'no' });
  const rest = { easyPaceUnknown: true, thresholdKnown: false };
  assert.deepEqual(keys(4, { ...answers, ...rest, maxHrKnown: true }, no), ['maxHr']);
  assert.deepEqual(keys(4, { ...answers, ...rest, maxHrKnown: true, maxHr: 300 }, no), ['maxHr']);
  assert.deepEqual(keys(4, { ...answers, ...rest, maxHrKnown: true, maxHr: 188 }, no), []);
  assert.deepEqual(keys(4, { ...answers, ...rest }, no), []);
});

test('a result over a year old is kept as a record; pain now or a recent injury shows the care notice', () => {
  assert.equal(isResultOld('2025-11-21', today), true);
  assert.equal(isResultOld('2025-11-22', today), false);
  assert.equal(isResultOld('', today), false);
  assert.equal(needsCareNotice({ painNow: 'mild' }), true);
  assert.equal(needsCareNotice({ painNow: 'limits' }), true);
  assert.equal(needsCareNotice({ painNow: 'none', injured: true, injurySince: 'lt3m' }), true);
  assert.equal(needsCareNotice({ painNow: 'none', injured: true, injurySince: '3-12m' }), false);
  assert.equal(needsCareNotice({ painNow: 'none', injured: false }), false);
});

test('what a "no" hid is not saved, and only complete results are', () => {
  const answers: IntakeAnswersDto = {
    ranLast3Months: false, lastRan: '6-12m', weeklyKm: 30, peakWeeklyKm: 50, consecutiveWeeks: '4-8',
    injured: false, injuryText: 'knee', injurySince: 'lt3m', strength: false, strengthFrequency: '2',
    goalKind: 'health', raceName: 'Tel Aviv', raceDistance: 'other', raceDistanceOther: '25', ranBefore: false, runningBackground: 'x',
    easyPaceSeconds: 400, thresholdKnown: true, thresholdPaceSeconds: 300, maxHrKnown: false, maxHr: 190,
    painNow: 'none', painText: 'shin', runDays: [1, 3], restDays: [6], noRestPreference: true,
  };
  const saved = intakeAnswersToSave(answers, { today, hasResult: 'yes', results: [
    { distance: '5k', time: '25:00', timeSeconds: 1500, date: '2026-10-10', route: 'track' },
    { distance: '', time: '', timeSeconds: null, date: '' },
  ] });
  assert.equal(saved.lastRan, '6-12m');
  assert.equal(saved.weeklyKm, null);
  assert.equal(saved.peakWeeklyKm, null);
  assert.equal(saved.consecutiveWeeks, null);
  assert.equal(saved.injuryText, null);
  assert.equal(saved.injurySince, null);
  assert.equal(saved.strengthFrequency, null);
  assert.equal(saved.raceName, null);
  assert.equal(saved.raceDistance, null);
  assert.equal(saved.raceDistanceOther, null);
  assert.equal(saved.runningBackground, null);
  assert.equal(saved.easyPaceSeconds, null, 'a result replaces the self-estimated paces');
  assert.equal(saved.thresholdPaceSeconds, null);
  assert.equal(saved.maxHr, null);
  assert.equal(saved.painText, null);
  assert.deepEqual(saved.restDays, [], 'run days replace the old rest days');
  assert.equal(saved.noRestPreference, false);
  assert.deepEqual(saved.results, [{ distance: '5k', timeSeconds: 1500, date: '2026-10-10', route: 'track' }]);
  assert.deepEqual(intakeAnswersToSave(answers, { today, hasResult: 'no', results: [] }).results, []);
  const ran = intakeAnswersToSave({ ...answers, ranLast3Months: true, easyPaceUnknown: true, thresholdKnown: false }, { today, hasResult: 'no', results: [] });
  assert.equal(ran.lastRan, null);
  assert.equal(ran.weeklyKm, 30);
  assert.equal(ran.easyPaceSeconds, null, '"I don’t know" drops the typed pace');
  assert.equal(ran.thresholdPaceSeconds, null);
});

test('the onboarding paces: the newest result, else the threshold, else the easy pace, else "unknown"', () => {
  const request = intakeOnboardingRequest({}, ctx({ hasResult: 'yes', results: [
    { distance: '10k', time: '55:00', timeSeconds: 3300, date: '2026-06-01' },
    { distance: '5k', time: '25:00', timeSeconds: 1500, date: '2026-10-10' },
  ] }));
  assert.ok(request);
  assert.match(JSON.stringify(request), /1500/);
  assert.equal(intakeOnboardingRequest({}, ctx({ hasResult: '' })), null);
  const no = ctx({ hasResult: 'no' });
  assert.deepEqual(intakeOnboardingRequest({ easyPaceSeconds: 375, thresholdKnown: true, thresholdPaceSeconds: 290 }, no), { noResultChoice: 'threshold', thresholdPaceSeconds: 290 });
  assert.deepEqual(intakeOnboardingRequest({ easyPaceSeconds: 375, thresholdKnown: false }, no), { noResultChoice: 'easy', easyPaceSeconds: 375 });
  assert.deepEqual(intakeOnboardingRequest({ easyPaceUnknown: true, thresholdKnown: false }, no), { noResultChoice: 'unknown' });
  assert.deepEqual(intakeOnboardingRequest({ easyPaceSeconds: 200, thresholdKnown: false }, no), { noResultChoice: 'unknown' }, 'outside the server range');
});

test('numbers accept a comma and stay in range; saved results come back as rows', () => {
  assert.equal(parseIntakeNumber('72,5', { min: 30, max: 250 }), 72.5);
  assert.equal(parseIntakeNumber('171.6', { min: 100, max: 230, integer: true }), 172);
  assert.equal(parseIntakeNumber('5', { min: 30, max: 250 }), null);
  assert.equal(parseIntakeNumber('', { min: 0, max: 10 }), null);
  assert.deepEqual(resultDrafts([{ distance: 'half', timeSeconds: 5432, date: '2026-01-01', route: 'hills' }]), [
    { distance: 'half', time: '1:30:32', timeSeconds: 5432, date: '2026-01-01', route: 'hills' },
  ]);
});

test('a pace typed on the phone keypad gets its colon by itself (2026-11-22 QA: no colon on the numeric keypad)', () => {
  assert.equal(typePaceText('4'), '4');
  assert.equal(typePaceText('41'), '41');
  assert.equal(typePaceText('415'), '4:15');
  assert.equal(typePaceText('1015'), '10:15');
  assert.equal(typePaceText('4:15'), '4:15', 'a typed colon (computer) stays one colon');
  assert.equal(typePaceText('4:1'), '41', 'deleting the last digit drops the colon');
  assert.equal(typePaceText('12345'), '12:34', 'four digits at most');
});

test('improve goal: distance, today and a faster goal are needed, and the gap shows', () => {
  const ctx = { today: '2026-11-22', hasResult: 'no' as const, results: [] };
  assert.ok(intakeScreenErrors(6, { goalKind: 'improve' }, ctx).improve, 'no distance');
  assert.ok(intakeScreenErrors(6, { goalKind: 'improve', improveDistance: '10k', improveCurrentSeconds: 3000 }, ctx).improve, 'no goal time');
  assert.ok(intakeScreenErrors(6, { goalKind: 'improve', improveDistance: '10k', improveCurrentSeconds: 3000, improveTargetSeconds: 3000 }, ctx).improve, 'not faster');
  const answers: IntakeAnswersDto = { goalKind: 'improve', improveDistance: '10k', improveCurrentSeconds: 3000, improveTargetSeconds: 2820 };
  assert.deepEqual(intakeScreenErrors(6, answers, ctx), {});
  assert.deepEqual(improveGap(answers), { savedSeconds: 180, percent: 6, paceNowSeconds: 300, paceTargetSeconds: 282 });
  assert.equal(improveGap({ ...answers, improveTargetSeconds: 3100 }), null);
  const other = intakeAnswersToSave({ ...answers, goalKind: 'health' }, ctx);
  assert.equal(other.improveDistance, null, 'another goal drops the improve answers');
  assert.equal(intakeAnswersToSave(answers, ctx).improveTargetSeconds, 2820);
});

test('improve goal starts from the latest result of that distance', () => {
  const results = [
    { distance: '10k' as const, time: '', timeSeconds: 3100, date: '2026-01-10' },
    { distance: '10k' as const, time: '', timeSeconds: 3000, date: '2026-09-01' },
    { distance: '5k' as const, time: '', timeSeconds: 1400, date: '2026-10-01' },
  ];
  assert.equal(latestResultSeconds(results, '10k'), 3000);
  assert.equal(latestResultSeconds(results, 'half'), null);
});

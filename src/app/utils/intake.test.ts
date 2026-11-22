import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthMeDto, IntakeAnswersDto } from '../api/contracts';
import {
  improveGap,
  intakeAnswersToSave,
  latestResultSeconds,
  intakeOnboardingRequest,
  intakeScreenErrors,
  isIntakeCardShown,
  mainSportOf,
  parseIntakeNumber,
  resultDrafts,
  setNoRestPreference,
  setNoSport,
  toggleRestDay,
  toggleSport,
  typePaceText,
  type IntakeScreenContext,
} from './intake.ts';

const today = '2026-11-22';
const ctx = (extra: Partial<IntakeScreenContext> = {}): IntakeScreenContext => ({ today, hasResult: '', results: [], ...extra });
const auth = (intake: AuthMeDto['intake'], required = false) => ({ intake, onboarding: { required } } as Pick<AuthMeDto, 'intake' | 'onboarding'>);

test('the Home card shows while the intake is needed or requested, never during the onboarding', () => {
  assert.equal(isIntakeCardShown(auth({ needed: true, requested: false } as AuthMeDto['intake'])), true);
  assert.equal(isIntakeCardShown(auth({ needed: false, requested: true } as AuthMeDto['intake'])), true);
  assert.equal(isIntakeCardShown(auth({ needed: false, requested: false } as AuthMeDto['intake'])), false);
  assert.equal(isIntakeCardShown(auth({ needed: true, requested: false } as AuthMeDto['intake'], true)), false);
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

test('rest days and "no preference" exclude each other', () => {
  let answers = toggleRestDay(toggleRestDay({}, 5), 1);
  assert.deepEqual(answers.restDays, [1, 5]);
  answers = setNoRestPreference(answers);
  assert.deepEqual(answers.restDays, []);
  answers = toggleRestDay(answers, 6);
  assert.equal(answers.noRestPreference, false);
});

test('every screen asks for its required answers only', () => {
  assert.deepEqual(Object.keys(intakeScreenErrors(1, {}, ctx())), ['sleepHours'], 'city, occupation, height and weight are optional');
  assert.deepEqual(Object.keys(intakeScreenErrors(2, {}, ctx())), ['weeklySportHours', 'restDays', 'gymAccess']);
  assert.deepEqual(Object.keys(intakeScreenErrors(3, { sports: ['gym'] }, ctx())), ['mainSportYears', 'ranBefore']);
  assert.deepEqual(Object.keys(intakeScreenErrors(4, { ranLast3Months: true }, ctx())), ['runsPerWeek', 'weeklyKm', 'hasResult']);
  assert.deepEqual(Object.keys(intakeScreenErrors(4, { ranLast3Months: false }, ctx({ hasResult: 'no' }))), []);
  assert.deepEqual(Object.keys(intakeScreenErrors(5, { injured: false, strength: true, shoesAge: 'lt3m' }, ctx())), ['strengthFrequency']);
  assert.deepEqual(Object.keys(intakeScreenErrors(6, { goalKind: 'race', raceDate: '2026-11-01' }, ctx())), ['raceDate'], 'a race in the past');
  assert.deepEqual(Object.keys(intakeScreenErrors(6, { goalKind: 'health' }, ctx())), []);
});

test('a result needs a distance, a time and a date that is not in the future', () => {
  const late = { distance: '10k' as const, time: '50:00', timeSeconds: 3000, date: '2026-12-01' };
  assert.ok(intakeScreenErrors(4, { ranLast3Months: false }, ctx({ hasResult: 'yes', results: [late] })).results);
  assert.equal(intakeScreenErrors(4, { ranLast3Months: false }, ctx({ hasResult: 'yes', results: [{ ...late, date: '2026-10-01' }] })).results, undefined);
});

test('the onboarding without a result asks for a pace', () => {
  const pace = { choice: '' as const, paceSeconds: null };
  assert.ok(intakeScreenErrors(4, { ranLast3Months: false }, ctx({ hasResult: 'no', pace })).pace);
  assert.equal(intakeScreenErrors(4, { ranLast3Months: false }, ctx({ hasResult: 'no', pace: { choice: 'easy', paceSeconds: 360 } })).pace, undefined);
});

test('what a "no" hid is not saved, and only complete results are', () => {
  const answers: IntakeAnswersDto = {
    ranLast3Months: false, weeklyKm: 30, injured: false, injuryText: 'knee', strength: false, strengthFrequency: '2',
    goalKind: 'health', raceName: 'Tel Aviv', ranBefore: false, runningBackground: 'x',
  };
  const saved = intakeAnswersToSave(answers, { today, hasResult: 'yes', results: [
    { distance: '5k', time: '25:00', timeSeconds: 1500, date: '2026-10-10' },
    { distance: '', time: '', timeSeconds: null, date: '' },
  ] });
  assert.equal(saved.weeklyKm, null);
  assert.equal(saved.injuryText, null);
  assert.equal(saved.strengthFrequency, null);
  assert.equal(saved.raceName, null);
  assert.equal(saved.runningBackground, null);
  assert.deepEqual(saved.results, [{ distance: '5k', timeSeconds: 1500, date: '2026-10-10' }]);
  assert.deepEqual(intakeAnswersToSave(answers, { today, hasResult: 'no', results: [] }).results, []);
});

test('the onboarding paces come from the newest result', () => {
  const request = intakeOnboardingRequest(ctx({ hasResult: 'yes', results: [
    { distance: '10k', time: '55:00', timeSeconds: 3300, date: '2026-06-01' },
    { distance: '5k', time: '25:00', timeSeconds: 1500, date: '2026-10-10' },
  ] }));
  assert.ok(request);
  assert.match(JSON.stringify(request), /1500/);
  assert.equal(intakeOnboardingRequest(ctx({ hasResult: '' })), null);
});

test('numbers accept a comma and stay in range; saved results come back as rows', () => {
  assert.equal(parseIntakeNumber('72,5', { min: 30, max: 250 }), 72.5);
  assert.equal(parseIntakeNumber('171.6', { min: 100, max: 230, integer: true }), 172);
  assert.equal(parseIntakeNumber('5', { min: 30, max: 250 }), null);
  assert.equal(parseIntakeNumber('', { min: 0, max: 10 }), null);
  assert.deepEqual(resultDrafts([{ distance: 'half', timeSeconds: 5432, date: '2026-01-01' }]), [
    { distance: 'half', time: '1:30:32', timeSeconds: 5432, date: '2026-01-01' },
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

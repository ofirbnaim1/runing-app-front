// The coach's hard rules for a proposed week (2026-11-14): a day never goes past its cap, km that do not fit are
// left out, and the free days decide how many hard sessions the week holds.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays, easyDayCapKm } from './week-autofill.ts';
import { computeWeekProposal, freeDaysOf, weekShape, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

const WEEK = '2026-11-15'; // a Sunday
const day = (index: number) => addDays(WEEK, index);

const history = (extra: Partial<WeekProposalHistory> = {}): WeekProposalHistory => ({
  recentWeeksKm: [83, 85, 80],
  lastLongKm: 31,
  recentQuality: [],
  painDates: [],
  nextRace: null,
  ...extra,
});

const athlete = (extra: Partial<WeekAutofillAthleteContext> = {}): WeekAutofillAthleteContext => ({
  athleteId: 'a1',
  targetKm: 85,
  targetIsCarried: false,
  previousWeekTargetKm: 85,
  previousWeekCompletedKm: 83,
  completedKm: 0,
  unplannedRuns: [],
  restDays: [],
  restDaysThisWeek: null,
  longRunDay: 6,
  easyTarget: { mode: 'none', easySlowPaceSeconds: 300, vdot: 55, hrLow: 140, hrHigh: 150, maxHr: 190 },
  blockedDates: [],
  history: history(),
  ...extra,
});

const template = (templateId: string, workoutType: string, mainVolume: number, km = 14): ProposalTemplate => ({ templateId, name: templateId, code: templateId.toUpperCase(), workoutType, km, mainVolume });
const LIBRARY: ProposalTemplate[] = [
  template('int-a', 'intervals', 5000),
  template('int-b', 'intervals', 7000),
  template('tmp-a', 'tempo', 6000),
  template('tmp-b', 'threshold', 8000),
  template('fk-a', 'fartlek', 5000),
  template('pr-a', 'progression', 8000),
];

const away = (...indexes: number[]) => indexes.map((index) => ({ date: day(index), reason: 'unavailable' })) as WeekAutofillAthleteContext['blockedDates'];
const propose = (extra: Partial<WeekAutofillAthleteContext> = {}) =>
  computeWeekProposal({ athlete: athlete(extra), assignments: [], weekStart: WEEK, today: WEEK, templates: LIBRARY });
const kinds = (result: ReturnType<typeof propose>) => ({
  quality: result.suggestions.filter((item) => item.kind === 'quality').length,
  long: result.suggestions.filter((item) => item.kind === 'long').length,
  easy: result.suggestions.filter((item) => item.kind === 'easy'),
});

test('the easy day cap is the higher of 60% of the long run and 20% of the week', () => {
  assert.equal(easyDayCapKm(85, 20), 17);
  assert.equal(easyDayCapKm(60, 30), 18);
  assert.equal(easyDayCapKm(100, 32), 20);
  assert.equal(easyDayCapKm(20, null), 5);
});

test('the coach table: free days decide the hard sessions of the week', () => {
  assert.deepEqual(weekShape(7), { quality: 2, long: true });
  assert.deepEqual(weekShape(6), { quality: 2, long: true });
  assert.deepEqual(weekShape(5), { quality: 2, long: false });
  assert.deepEqual(weekShape(4), { quality: 1, long: false });
  assert.deepEqual(weekShape(3), { quality: 1, long: false });
  assert.deepEqual(weekShape(2), { quality: 0, long: false });
  assert.equal(freeDaysOf(away(0, 1, 2, 3, 4), WEEK), 2);
  // A race day and a day of another week are not blocked days.
  assert.equal(freeDaysOf([{ date: day(6), reason: 'race' }, { date: day(9), reason: 'unavailable' }] as WeekAutofillAthleteContext['blockedDates'], WEEK), 7);
});

test('REGRESSION 2026-11-14: five blocked days never give 53 km easy and a 32 km long on the two days left', () => {
  const result = propose({ blockedDates: away(0, 1, 2, 3, 4) });
  const { quality, long, easy } = kinds(result);

  assert.equal(quality, 0);
  assert.equal(long, 0);
  assert.equal(easy.length, 2);
  const cap = easyDayCapKm(result.proposal!.volumeKm, 31);
  for (const run of easy) assert.ok(run.km <= cap, `${run.date} holds ${run.km} km, over the ${cap} km cap`);
  assert.ok(result.suggestedKm <= 2 * cap);
  assert.ok((result.droppedKm ?? 0) > 0);
  assert.equal(result.warnings.some((item) => item.code === 'cannot_place'), false);
  assert.ok(result.proposal!.notes.some((note) => note.includes('רק 2 ימים פנויים')));
  assert.ok(result.proposal!.notes.some((note) => note.includes('ק"מ במקום')));
  // Every text about the week says what it really holds, never the volume that did not fit.
  const placed = result.suggestions.reduce((sum, item) => sum + item.km, 0);
  assert.equal(result.proposal!.volumeKm, placed);
  assert.ok(result.proposal!.whyLines.some((line) => line.startsWith(placed + ' ק"מ:') && line.includes('לא נכנסים בימים הפנויים')));
  assert.equal(result.proposal!.whyLines.some((line) => line.startsWith(result.proposal!.volumeKm + (result.droppedKm ?? 0) + ' ק"מ:')), false);
  // No long run this week: the cap is 20% of the week, not 60% of a long run that is not there.
  for (const run of easy) assert.ok(run.km <= 17);
});

test('five free days hold two quality sessions and no long run; three hold one', () => {
  assert.deepEqual({ ...kinds(propose({ blockedDates: away(0, 1) })), easy: undefined }, { quality: 2, long: 0, easy: undefined });
  assert.deepEqual({ ...kinds(propose({ blockedDates: away(0, 1, 2, 3) })), easy: undefined }, { quality: 1, long: 0, easy: undefined });
});

test('a full week holds two quality sessions and the long run, and no easy day passes its cap', () => {
  const result = propose();
  const { quality, long, easy } = kinds(result);
  assert.equal(quality, 2);
  assert.equal(long, 1);
  const longKm = result.suggestions.find((item) => item.kind === 'long')!.km;
  const cap = easyDayCapKm(result.proposal!.volumeKm, longKm);
  for (const run of easy) assert.ok(run.km <= cap, `${run.date} holds ${run.km} km, over the ${cap} km cap`);
});

test('an athlete who runs five days as a habit still gets two quality sessions and the long run', () => {
  const { quality, long } = kinds(propose({ restDays: [0, 4] }));
  assert.equal(quality, 2);
  assert.equal(long, 1);
});

test('a reduction week steps down its volume only: both quality sessions stay', () => {
  const result = propose({ history: history({ recentWeeksKm: [86, 84, 82] }), targetKm: 95 });
  assert.ok(result.proposal!.volumeKm < 86);
  assert.equal(kinds(result).quality, 2);
});

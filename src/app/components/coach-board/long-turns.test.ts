import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays } from './week-autofill.ts';
import { computeWeekProposal, lastLongWasStrong, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

// Strong and plain long runs take turns week by week; a strong one every week only in the specific phase
// (approved 2026-11-29, r-long: 13 strong of his 29 long runs, the engine gave a strong one almost every week).

const WEEK = '2026-11-01';
const day = (index: number) => addDays(WEEK, index);
const long = (date: string, code: string) => ({ date, code, workoutType: 'long', executed: true, score: 90 });

test('a strong long run has a part faster than plain easy', () => {
  assert.equal(lastLongWasStrong([long(day(-1), 'LONG·15K›5K@M·20.0KM')], WEEK), true);
  assert.equal(lastLongWasStrong([long(day(-1), 'LONG·7K@T')], WEEK), true);
  assert.equal(lastLongWasStrong([long(day(-1), 'LONG·5K›5K@E-15s›5K@E-30s·15.0KM')], WEEK), true);
  assert.equal(lastLongWasStrong([long(day(-1), 'LONG·20K')], WEEK), false);
  assert.equal(lastLongWasStrong([long(day(-1), 'LNG · 21K@E')], WEEK), false);
  // The latest one counts, and only within the 13 days before the week.
  assert.equal(lastLongWasStrong([long(day(-8), 'LONG·15K›5K@M'), long(day(-1), 'LONG·20K')], WEEK), false);
  assert.equal(lastLongWasStrong([long(day(-20), 'LONG·15K›5K@M')], WEEK), false);
  assert.equal(lastLongWasStrong([], WEEK), false);
});

function weekLong(recentQuality: WeekProposalHistory['recentQuality'], nextRace: WeekProposalHistory['nextRace'] = null) {
  const history: WeekProposalHistory = { recentWeeksKm: [50, 52, 48], lastLongKm: 18, painDates: [], nextRace, recentQuality };
  const athlete: WeekAutofillAthleteContext = {
    athleteId: 'a1', targetKm: 50, targetIsCarried: false, previousWeekTargetKm: 50, previousWeekCompletedKm: 50, completedKm: 0, unplannedRuns: [],
    restDays: [5], restDaysThisWeek: null, longRunDay: 6, blockedDates: [], history,
    easyTarget: { mode: 'none', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 },
  };
  const finish = (km: number, pace = 'M'): ProposalTemplate => ({ templateId: `lng-${pace}-${km}`, name: `LONG · ${km}K`, code: `LONG · ${km}K`, workoutType: 'long', km, mainVolume: Math.round(km * 0.25) * 1000, longFinish: pace });
  const plain = (km: number): ProposalTemplate => ({ templateId: `lng-easy-${km}`, name: `LNG · ${km}K@E`, code: `LNG · ${km}K@E`, workoutType: 'long', km, mainVolume: km * 1000, longEasy: true });
  const templates: ProposalTemplate[] = [
    { templateId: 'i5', name: 'INTV·5×(1K@I+2m)', code: 'INTV·5×(1K@I+2m)', workoutType: 'intervals', km: 11, mainVolume: 5000 },
    { templateId: 't1', name: 'TMPO·25m@T', code: 'TMPO·25m@T', workoutType: 'tempo', km: 11, mainVolume: 6000 },
    ...Array.from({ length: 20 }, (_, index) => finish(10 + index)),
    ...Array.from({ length: 20 }, (_, index) => finish(10 + index, 'HM')),
    ...Array.from({ length: 20 }, (_, index) => plain(10 + index)),
  ];
  return computeWeekProposal({ athlete, assignments: [], weekStart: WEEK, today: WEEK, templates }).suggestions.find((item) => item.kind === 'long')!;
}

test('after a strong long run the week gets the plain one; after a plain one, the strong one', () => {
  const afterStrong = weekLong([long(day(-1), 'LONG·15K›5K@M')]);
  assert.match(afterStrong.templateId ?? '', /^lng-easy-/);
  assert.match(afterStrong.why ?? '', /מתחלפות/);
  const afterPlain = weekLong([long(day(-1), 'LONG·18K')]);
  assert.match(afterPlain.templateId ?? '', /^lng-M-/);
});

test('in the specific phase the long run is strong every week', () => {
  // A goal half 5 weeks out: the specific phase.
  const race = { date: addDays(WEEK, 5 * 7 + 6), title: 'חצי', distanceKm: 21.1, priority: 'A', weeksOut: 5 };
  const pick = weekLong([long(day(-1), 'LONG·15K›5K@M')], race);
  assert.match(pick.templateId ?? '', /^lng-HM-/);
});

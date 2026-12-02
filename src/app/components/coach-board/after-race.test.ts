import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays } from './week-autofill.ts';
import { afterRaceKind, computeWeekProposal, isLightSpeed, maintenanceQuality, onTheWayToARace, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

// The week after a race (approved 2026-11-29, r-afterrace): after a race up to 10 km light speed (1′/1′ or 30″, as
// the coach gave on 2.11 and 4.11 after the races of 28.10), after a half or longer one light session and a plain
// long run. The engine gave its usual ladder step, one session, with nothing about the race's distance.

const WEEK = '2026-11-01';
const day = (index: number) => addDays(WEEK, index);

test('light speed is reps of a minute or less with a rest as long, easy or open', () => {
  const light = (code: string, workoutType: string) => isLightSpeed({ code, workoutType });
  assert.equal(light('FRTK·20×(1m@fast/1m)·~13.9KM', 'fartlek'), true);
  assert.equal(light('REPS·8×(30s@R+1m@E)', 'repetitions'), true);
  assert.equal(light('FRTK·12×(1m@10K/1m@M)', 'fartlek'), false);
  assert.equal(light('FRTK·4×(3m@I/2m)', 'fartlek'), false);
  assert.equal(light('INTV·15×(400@5K+200)', 'intervals'), false);
});

test('the week after a race is short up to 10 km, long from more or without a distance', () => {
  assert.equal(afterRaceKind(day(-4), 10, WEEK), 'short');
  assert.equal(afterRaceKind(day(-2), 21.1, WEEK), 'long');
  assert.equal(afterRaceKind(day(-2), null, WEEK), 'long');
  assert.equal(afterRaceKind(day(-9), 10, WEEK), null);
  // No race ahead: two light sessions after a 10 km race, one after a half.
  assert.equal(maintenanceQuality(day(-4), WEEK, false, 10), 2);
  assert.equal(maintenanceQuality(day(-4), WEEK, false, 21.1), 1);
  assert.equal(maintenanceQuality(day(-4), WEEK, false), 1);
});

function weekAfter(raceKm: number, extra: ProposalTemplate[] = []) {
  const history: WeekProposalHistory = {
    recentWeeksKm: [50, 52, 48], lastLongKm: 18, painDates: [], nextRace: null, lastRaceDate: day(-4), lastRaceDistanceKm: raceKm,
    recentQuality: [
      // A second quality session that week: the coach gives this athlete two.
      { date: day(-12), code: 'PROG·10K[2]:6K@E›4K@M', workoutType: 'progression', sourceTemplateId: null, executed: true, score: 95 },
      { date: day(-10), code: 'INTV·5×(1K@I+2m)', workoutType: 'intervals', sourceTemplateId: 'i5', executed: true, score: 95 },
    ],
  };
  const athlete: WeekAutofillAthleteContext = {
    athleteId: 'a1', targetKm: 50, targetIsCarried: false, previousWeekTargetKm: 50, previousWeekCompletedKm: 50, completedKm: 0, unplannedRuns: [],
    restDays: [5], restDaysThisWeek: null, longRunDay: 6, blockedDates: [], history,
    easyTarget: { mode: 'none', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 },
  };
  const tpl = (templateId: string, code: string, workoutType: string, mainVolume: number, km = 11): ProposalTemplate => ({ templateId, name: code, code, workoutType, km, mainVolume });
  const templates = [
    tpl('i5', 'INTV·5×(1K@I+2m)', 'intervals', 5000),
    tpl('i6', 'INTV·6×(1K@I+2m)', 'intervals', 6000),
    tpl('t1', 'TMPO·25m@T', 'tempo', 6000),
    tpl('f1', 'FRTK·12×(1m@I/1m@E)', 'fartlek', 3000),
    tpl('f2', 'FRTK·20×(1m@fast/1m)', 'fartlek', 5000),
    tpl('r1', 'REPS·8×(30s@R+1m@E)', 'repetitions', 1600),
    tpl('r2', 'REPS·12×(30s@R+1m@E)', 'repetitions', 2400),
  ];
  return computeWeekProposal({ athlete, assignments: [], weekStart: WEEK, today: WEEK, templates: [...templates, ...extra] });
}

test('after a 10 km race the quality sessions are light speed', () => {
  const result = weekAfter(10);
  const quality = result.suggestions.filter((item) => item.kind === 'quality');
  assert.equal(quality.length, 2);
  assert.deepEqual(quality.map((item) => item.workoutType).sort(), ['fartlek', 'repetitions']);
  assert.ok(quality.every((item) => /^(f|r)/.test(item.templateId ?? '')));
  assert.match(quality[0].why ?? '', /שבוע אחרי מירוץ 10 ק"מ: מהירות קלה/);
  assert.ok(result.proposal?.whyLines.some((line) => line === 'שבוע אחרי מירוץ קצר: מהירות קלה'));
});

test('after a half one light session and a long run without a fast finish', () => {
  const result = weekAfter(21.1);
  const quality = result.suggestions.filter((item) => item.kind === 'quality');
  assert.equal(quality.length, 1);
  assert.equal(quality[0].workoutType, 'fartlek');
  assert.ok(result.proposal?.whyLines.some((line) => line.startsWith('שבוע אחרי מירוץ ארוך')));
});

// Live check 6.12: Yuval ran a B half on 4.12 with his A half on 8.1 ahead; the rule cut his week to one light fartlek.
// A B race on the way to an A race changes nothing after it (r-recovery: no; 22.11 Aviv got a plain week).
test('a B or C race on the way to an A race leaves the week after it as it was', () => {
  const ahead = { date: addDays(WEEK, 60), title: 'חצי', distanceKm: 21.1, priority: 'A', weeksOut: 8 };
  assert.equal(onTheWayToARace({ lastRaceDate: day(-2), lastRacePriority: 'B', nextRace: ahead }), true);
  assert.equal(onTheWayToARace({ lastRaceDate: day(-2), lastRacePriority: null, nextRace: ahead }), true);
  assert.equal(onTheWayToARace({ lastRaceDate: day(-2), lastRacePriority: 'A', nextRace: ahead }), false);
  assert.equal(onTheWayToARace({ lastRaceDate: day(-2), lastRacePriority: 'B', nextRace: { ...ahead, priority: 'B' } }), false);
  assert.equal(onTheWayToARace({ lastRaceDate: day(-2), lastRacePriority: 'B', nextRace: null }), false);
});

// Replay 2026-11-29: the one check flagged 18×30s after a race as "under 12 minutes"; light speed is short by nature.
test('light speed the week after a race is not flagged as under the floor', () => {
  const small: ProposalTemplate = { templateId: 'f0', name: 'FRTK·18×(30s@fast/1m)', code: 'FRTK·18×(30s@fast/1m)', workoutType: 'fartlek', km: 8, mainVolume: 1800 };
  const result = weekAfter(10, [small]);
  assert.ok(result.suggestions.some((item) => item.templateId === 'f0'));
  assert.equal((result.proposal?.review ?? []).some((line) => line.includes('מתחת ל-12')), false);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays } from './week-autofill.ts';
import { computeWeekProposal, QUALITY_FLOOR_SECONDS, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

// No quality session under 12 minutes of work (approved 2026-11-29, r-floor): at a low volume one real session
// instead of two tiny ones. The engine stepped down to 6-8 minutes of work and gave two of them.

const WEEK = '2026-11-01';
const day = (index: number) => addDays(WEEK, index);
const tpl = (templateId: string, code: string, workoutType: string, minutes: number): ProposalTemplate =>
  ({ templateId, name: code, code, workoutType, km: 8, mainVolume: minutes * 200, mainSeconds: minutes * 60 });

const templates = [
  tpl('i1', 'INTV·4×(400@I+1m)', 'intervals', 6),
  tpl('i2', 'INTV·4×(2m@I+1m)', 'intervals', 8),
  tpl('i3', 'INTV·4×(3m@I+2m)', 'intervals', 12),
  tpl('i4', 'INTV·5×(3m@I+2m)', 'intervals', 15),
  tpl('t1', 'TMPO·8m@T', 'tempo', 8),
  tpl('t2', 'TMPO·12m@T', 'tempo', 12),
  tpl('t3', 'TMPO·16m@T', 'tempo', 16),
  tpl('r1', 'REPS·8×(200@R+200)', 'repetitions', 5),
  tpl('r2', 'REPS·10×(200@R+200)', 'repetitions', 6),
];

function week(weeklyKm: number, recent: WeekProposalHistory['recentQuality'], pool = templates) {
  const history: WeekProposalHistory = {
    recentWeeksKm: [weeklyKm, weeklyKm, weeklyKm], lastLongKm: Math.round(weeklyKm / 3), painDates: [], nextRace: null, recentQuality: recent,
  };
  const athlete: WeekAutofillAthleteContext = {
    athleteId: 'a1', targetKm: weeklyKm, targetIsCarried: false, previousWeekTargetKm: weeklyKm, previousWeekCompletedKm: weeklyKm, completedKm: 0, unplannedRuns: [],
    restDays: [5], restDaysThisWeek: null, longRunDay: 6, blockedDates: [], history,
    easyTarget: { mode: 'none', easySlowPaceSeconds: 360, vdot: 40, hrLow: 145, hrHigh: 155, maxHr: 190 },
  };
  return computeWeekProposal({ athlete, assignments: [], weekStart: WEEK, today: WEEK, templates: pool });
}

const quality = (result: ReturnType<typeof week>) => result.suggestions.filter((item) => ['intervals', 'tempo', 'repetitions', 'fartlek'].includes(item.workoutType ?? ''));
const work = (code: string) => (templates.find((item) => item.code === code)?.mainSeconds ?? 0);

test('a step under 12 minutes of work goes up to the first step at 12 or more', () => {
  const result = week(40, [{ date: day(-7), code: 'INTV·4×(400@I+1m)', workoutType: 'intervals', sourceTemplateId: 'i1', executed: true, score: 95 }]);
  const picks = quality(result);
  assert.ok(picks.length >= 1, JSON.stringify(result.suggestions.map((item) => item.code)));
  for (const pick of picks) {
    if (pick.workoutType === 'repetitions') continue;
    assert.ok(work(pick.code ?? '') >= QUALITY_FLOOR_SECONDS, `${pick.code} is under 12 minutes`);
  }
});

test('repetitions stay short: they are short by nature', () => {
  const result = week(40, [{ date: day(-7), code: 'REPS·8×(200@R+200)', workoutType: 'repetitions', sourceTemplateId: 'r1', executed: true, score: 95 }]);
  for (const pick of quality(result).filter((item) => item.workoutType === 'repetitions')) assert.ok(work(pick.code ?? '') < QUALITY_FLOOR_SECONDS);
});


test('when the volume cannot hold two sessions of 12 minutes, the week keeps one', () => {
  // Only big steps at 12+: the raised session is above what this week holds for the type.
  const pool = [tpl('i1', 'INTV·4×(400@I+1m)', 'intervals', 6), tpl('i9', 'INTV·6×(4m@I+2m)', 'intervals', 24), tpl('t1', 'TMPO·8m@T', 'tempo', 8), tpl('t9', 'TMPO·25m@T', 'tempo', 25)];
  const low = week(30, [], pool);
  assert.deepEqual(quality(low).map((item) => item.code), ['TMPO·25m@T']);
  assert.ok(low.proposal!.notes.some((note) => note.startsWith('אימון איכות אחד השבוע')));
  // A volume that holds them keeps two.
  assert.equal(quality(week(40, [], pool)).length, 2);
});

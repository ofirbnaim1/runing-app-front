import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { isFeelCode } from './feel-code.ts';
import { feelCandidates, proposalPool } from './week-proposal-catalog.ts';
import { computeWeekProposal, templatesFor } from './week-proposal.ts';
import { buildSettingsItems, draftFromContext } from './weekly-targets.ts';

setLang('he');

// The coach's answer of 2026-12-12 to the debrief suggestion "sessions by feel for an athlete starting out or back
// from a break": he marks the athlete himself, and the proposal then gives quality sessions with no pace to hit.

const WEEK = '2026-12-13';
const history = (extra: Partial<WeekProposalHistory> = {}): WeekProposalHistory => ({ recentWeeksKm: [17, 14, 13], lastLongKm: 7, recentQuality: [], painDates: [], nextRace: null, ...extra });
const athlete = (extra: Partial<WeekAutofillAthleteContext> = {}): WeekAutofillAthleteContext => ({
  athleteId: 'a1', targetKm: 20, targetIsCarried: false, previousWeekTargetKm: 18, previousWeekCompletedKm: 17, completedKm: 0, unplannedRuns: [],
  restDays: [5], restDaysThisWeek: null, longRunDay: 6, blockedDates: [], history: history(),
  easyTarget: { mode: 'none', easySlowPaceSeconds: 420, vdot: 35, hrLow: 150, hrHigh: 155, maxHr: 190 },
  ...extra,
});
const pace = { anchors: null, thresholdPaceSeconds: 330 } as never;
const propose = (extra: Partial<WeekAutofillAthleteContext> = {}) =>
  computeWeekProposal({ athlete: athlete(extra), assignments: [], weekStart: WEEK, today: WEEK, templates: proposalPool([], pace) });
const quality = (out: ReturnType<typeof propose>) => out.suggestions.filter((item) => item.kind === 'quality' && item.workoutType !== 'long');

test('a code is by feel when no run step carries a pace', () => {
  for (const code of ['FRTK·8×(2m@FEEL/1m)', 'HILL·6×(30s@fast+3m↓)', 'FRTK·4×(2m@fast/1m@medium)', 'FRTK·8×(220s@E+20s@FEEL)', 'FRTK·30m@FEEL']) assert.equal(isFeelCode(code), true, code);
  for (const code of ['FRTK·8×(2m@T/1m)', 'INTV·6×(800@I+2m@E)', 'TMPO·8K@HM', 'FRTK·4×(1K@3:40/1K)', 'HILL·8×(1m@5K+1m↓)', 'INTV·MICHIGAN·~15.4KM', 'EASY·30m@E']) assert.equal(isFeelCode(code), false, code);
});

test('the by-feel ladder has fartlek and hills steps, none with a pace and no fast segment under 2m in a fartlek', () => {
  const list = feelCandidates();
  assert.ok(list.filter((item) => item.workoutType === 'fartlek').length >= 5, String(list.length));
  assert.ok(list.some((item) => item.workoutType === 'hills'));
  assert.ok(list.every((item) => isFeelCode(item.code)), list.find((item) => !isFeelCode(item.code))?.code);
});

test('an athlete marked by feel gets quality sessions with no pace, and the reason says so', () => {
  const picks = quality(propose({ qualityByFeel: true }));
  assert.ok(picks.length > 0);
  for (const pick of picks) {
    assert.equal(isFeelCode(pick.code), true, pick.code);
    assert.match(pick.why ?? '', /לפי תחושה, כפי שסימנת לספורטאי/);
  }
});

test('an athlete not marked never climbs the by-feel ladder', () => {
  const pool = proposalPool([], pace);
  const own = templatesFor(pool, false);
  assert.ok(pool.some((item) => item.feelOnly));
  assert.ok(own.every((item) => !item.feelOnly));
  // The same athlete without the mark gets what they got before the by-feel ladder was added.
  const before = computeWeekProposal({ athlete: athlete(), assignments: [], weekStart: WEEK, today: WEEK, templates: pool.filter((item) => !item.feelOnly) });
  assert.deepEqual(quality(propose()).map((item) => item.code), quality(before).map((item) => item.code));
});

test('by feel: no race-pace sharpener, no long run with a faster finish', () => {
  const kept = templatesFor(proposalPool([], pace), true);
  assert.ok(kept.every((item) => !item.sharpener && !item.longFinish));
  assert.ok(kept.some((item) => item.longEasy));
  assert.ok(kept.some((item) => item.runwalkStep != null));
});

test('a season week by feel: the plan\'s intervals become a fartlek by feel', () => {
  const season = {
    weekNumber: 3, totalWeeks: 12, phase: 'build', deload: false, recovering: false, postRace: false, raceName: '10K', raceDate: '2027-03-01', raceDistanceKm: 10,
    plannedKm: 20, longKm: 8, keySession: 'intervals_10k', keySessionKm: 3, keySessionDay: 1, secondSession: 'hills', secondSessionKm: 1.5, secondSessionDay: 3, races: [],
  } as never;
  const picks = quality(propose({ qualityByFeel: true, season }));
  assert.ok(picks.length > 0);
  for (const pick of picks) assert.equal(isFeelCode(pick.code), true, pick.code);
  assert.ok(picks.some((pick) => pick.workoutType === 'fartlek'));
});

test('the weekly targets sheet sends the mark only when it changed', () => {
  const ctx = athlete();
  const draft = draftFromContext(ctx);
  assert.equal(draft.byFeel, false);
  assert.equal(buildSettingsItems('a1', draft, ctx), null);
  assert.deepEqual(buildSettingsItems('a1', { ...draft, byFeel: true }, ctx), { athleteId: 'a1', qualityByFeel: true });
  const marked = athlete({ qualityByFeel: true });
  assert.equal(draftFromContext(marked).byFeel, true);
  assert.deepEqual(buildSettingsItems('a1', { ...draftFromContext(marked), byFeel: false }, marked), { athleteId: 'a1', qualityByFeel: false });
});

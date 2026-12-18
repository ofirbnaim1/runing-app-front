import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory, WeekProposalSeason, WorkoutStep } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays, dayIndex, EMPTY_LOCKS, moveSuggestionDay, plainRunSteps, toApplyRun, type AthleteLocks, type AutofillAssignment } from './week-autofill.ts';
import { allCatalogCandidates, longEasyCandidates, proposalLongEasies, proposalPool } from './week-proposal-catalog.ts';
import { seasonLongChoice, seasonPick, seasonSessions } from './season-proposal.ts';
import { ladderDates, ladderLong, ladderRegular, ladderVariety, ladderWeekSessions, LADDER_PYRAMIDS } from './ladder-proposal.ts';
import {
  computeWeekProposal,
  firstWeekAutofill,
  editRunLock,
  editQualityLock,
  isDeloadWeek,
  isProposalReady,
  lastOfType,
  pickOnLadder,
  proposalLongKm,
  proposalPhase,
  proposalVolume,
  seasonLongCapKm,
  qualityDates,
  sharpenerAnchor,
  athleteLevel,
  isRunwalkAthlete,
  runwalkPick,
  templateLevel,
  typeCapSeconds,
  typeOrder,
  learnedCapFactor,
  weeklyMinutes,
  isGoalRace,
  painEffect,
  readableHistory,
  toProposalTemplates,
  workoutLevel,
  maintenanceQuality,
  ownQualityCount,
  withWeekRace,
  seasonWeekKm,
  weeksDone,
  workPaces,
  type ProposalTemplate,
} from './week-proposal.ts';

setLang('he');

const WEEK = '2026-10-18'; // a Sunday
const day = (index: number) => addDays(WEEK, index);

const history = (extra: Partial<WeekProposalHistory> = {}): WeekProposalHistory => ({
  recentWeeksKm: [50, 52, 48],
  lastLongKm: 16,
  recentQuality: [],
  painDates: [],
  nextRace: null,
  ...extra,
});

const athlete = (extra: Partial<WeekAutofillAthleteContext> = {}): WeekAutofillAthleteContext => ({
  athleteId: 'a1',
  targetKm: 70,
  targetIsCarried: false,
  previousWeekTargetKm: 60,
  previousWeekCompletedKm: 50,
  completedKm: 0,
  unplannedRuns: [],
  restDays: [5],
  restDaysThisWeek: null,
  longRunDay: 6,
  easyTarget: { mode: 'none', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 },
  blockedDates: [],
  history: history(),
  ...extra,
});

const template = (templateId: string, workoutType: string, mainVolume: number, km = 12): ProposalTemplate => ({
  templateId,
  name: templateId,
  code: templateId.toUpperCase(),
  workoutType,
  km,
  mainVolume,
});

const LIBRARY: ProposalTemplate[] = [
  template('int-a', 'intervals', 3000),
  template('int-b', 'intervals', 5000),
  template('int-c', 'intervals', 7000),
  template('tmp-a', 'tempo', 4000),
  template('tmp-b', 'threshold', 6000),
  template('fk-a', 'fartlek', 3000),
  template('hl-a', 'hills', 2000),
  template('pr-a', 'progression', 8000),
];

const propose = (input: { athlete?: Partial<WeekAutofillAthleteContext>; assignments?: AutofillAssignment[]; mode?: 'normal' | 'light' | 'no_quality' | 'break'; locks?: AthleteLocks; rejectedDates?: string[] } = {}) =>
  computeWeekProposal({
    athlete: athlete(input.athlete),
    assignments: input.assignments ?? [],
    weekStart: WEEK,
    today: WEEK,
    templates: LIBRARY,
    mode: input.mode,
    locks: input.locks,
    rejectedDates: input.rejectedDates,
  });

// QA 2026-11-21: "דחיית ההצעה" on a key session seemed to do nothing: the session came back one day earlier.
test('a rejected key session leaves the week; the other sessions keep their days', () => {
  const base = propose({ athlete: { targetKm: 50 } });
  const quality = base.suggestions.filter((item) => item.kind === 'quality');
  assert.ok(quality.length >= 1);
  const gone = quality[0].date;
  const after = propose({ athlete: { targetKm: 50 }, rejectedDates: [gone] });
  const left = after.suggestions.filter((item) => item.kind === 'quality');
  assert.equal(left.length, quality.length - 1);
  assert.deepEqual(left.map((item) => `${item.date}:${item.templateId}`), quality.slice(1).map((item) => `${item.date}:${item.templateId}`));
  assert.equal(after.suggestions.some((item) => item.date === gone), false);
});

test('a rejected long run leaves the week instead of moving to another day', () => {
  const base = propose({ athlete: { targetKm: 50 } });
  const long = base.suggestions.find((item) => item.kind === 'long');
  assert.ok(long);
  const after = propose({ athlete: { targetKm: 50 }, rejectedDates: [long.date] });
  assert.equal(after.suggestions.some((item) => item.kind === 'long'), false);
  assert.equal(after.suggestions.some((item) => item.date === long.date), false);
});

const race = (weeksOut: number, distanceKm = 21.1) => ({ date: day(weeksOut * 7 + 6), title: 'מרוץ', distanceKm, priority: 'A', weeksOut });

test('phase follows the weeks to the A race by its distance', () => {
  assert.equal(proposalPhase(history()), 'maintenance');
  assert.equal(proposalPhase(history({ nextRace: race(0) })), 'race');
  assert.equal(proposalPhase(history({ nextRace: race(2) })), 'taper');
  assert.equal(proposalPhase(history({ nextRace: race(5) })), 'specific');
  assert.equal(proposalPhase(history({ nextRace: race(10) })), 'build');
  assert.equal(proposalPhase(history({ nextRace: race(14) })), 'base');
  assert.equal(proposalPhase(history({ nextRace: race(3, 42.2) })), 'taper');
  assert.equal(proposalPhase(history({ nextRace: race(2, 10) })), 'specific');
});

test('volume grows 8% from the strongest of the 3 weeks, at most 5 km, and never above the coach target', () => {
  assert.deepEqual(proposalVolume({ history: history(), targetKm: 70, phase: 'maintenance', mode: 'normal' }), { km: 56, deload: false, averageKm: 52 });
  assert.equal(proposalVolume({ history: history({ recentWeeksKm: [80, 82, 78] }), targetKm: 100, phase: 'base', mode: 'normal' }).km, 87);
  assert.equal(proposalVolume({ history: history(), targetKm: 45, phase: 'base', mode: 'normal' }).km, 45);
  assert.equal(proposalVolume({ history: history(), targetKm: 70, phase: 'base', mode: 'light' }).km, 45);
  assert.equal(proposalVolume({ history: history({ recentWeeksKm: [] }), targetKm: 40, phase: 'base', mode: 'normal' }).km, 40);
});

test('three weeks that did not drop make a lighter fourth week', () => {
  assert.equal(isDeloadWeek([54, 52, 50]), true);
  assert.equal(isDeloadWeek([50, 52, 48]), false);
  assert.equal(isDeloadWeek([54, 52, 0]), false);
  // A comeback from a break (5 → 32 → 63) is not a build: no lighter week.
  assert.equal(isDeloadWeek([63, 32, 5]), false);
  assert.equal(proposalVolume({ history: history({ recentWeeksKm: [54, 52, 50] }), targetKm: 70, phase: 'base', mode: 'normal' }).km, 47);
});

test('the long run grows by 1 km, at most 35% of the week, shorter on a lighter week', () => {
  assert.equal(proposalLongKm({ lastLongKm: 16, volumeKm: 60, easySlowPaceSeconds: 335, lighter: false }), 17);
  assert.equal(proposalLongKm({ lastLongKm: 16, volumeKm: 40, easySlowPaceSeconds: 335, lighter: false }), 14);
  assert.equal(proposalLongKm({ lastLongKm: 16, volumeKm: 60, easySlowPaceSeconds: 335, lighter: true }), 13);
  assert.equal(proposalLongKm({ lastLongKm: null, volumeKm: 60, easySlowPaceSeconds: 335, lighter: false }), undefined);
});

test('the ladder steps up after 90%+, stays at 70-89%, steps down when missed; first time = lower third', () => {
  // Run twice in a row: a step up of over 30% more work needs it (rise-cap.test.ts).
  const recent = (score: number | null, executed = true) => [-14, -7].map((at) => ({ date: day(at), code: 'INT-B', workoutType: 'intervals', sourceTemplateId: 'int-b', executed, score }));
  const pick = (items: WeekProposalHistory['recentQuality'], lighter = false) =>
    pickOnLadder({ templates: LIBRARY, workoutType: 'intervals', recent: items, lighter })?.templateId;
  assert.equal(pick(recent(95)), 'int-c');
  assert.equal(pick(recent(80)), 'int-b');
  assert.equal(pick(recent(50)), 'int-a');
  // Not run: a session the coach gave himself keeps its size (his answer, 2026-12-12); one from a proposal steps down.
  assert.equal(pick(recent(null, false)), 'int-b');
  assert.equal(pick([{ ...recent(null, false)[0], fromProposal: true }]), 'int-a');
  assert.equal(pick([]), 'int-a');
  assert.equal(pick(recent(95), true), 'int-b');
  // A session from an approved proposal is climbed from like the coach's own.
  assert.equal(pick(recent(95).map((item) => ({ ...item, fromProposal: true }))), 'int-c');
  assert.equal(pickOnLadder({ templates: LIBRARY, workoutType: 'tempo', recent: [], lighter: false })?.templateId, 'tmp-a');
});

test('quality days avoid the long run, each other and the 3 days before a race', () => {
  const free = [0, 1, 2, 3, 4, 6].map(day);
  assert.deepEqual(qualityDates({ free, longDate: day(6), hardDates: new Set(), raceDates: [], count: 2 }), [day(1), day(3)]);
  // Monday and Wednesday also stay clear of a Friday long run.
  assert.deepEqual(qualityDates({ free, longDate: day(5), hardDates: new Set(), raceDates: [], count: 2 }), [day(1), day(3)]);
  assert.deepEqual(qualityDates({ free, longDate: day(6), hardDates: new Set([day(3)]), raceDates: [], count: 2 }), [day(1)]);
  assert.deepEqual(qualityDates({ free, longDate: null, hardDates: new Set(), raceDates: [day(4)], count: 1 }), [day(0)]);
});

test('the week after a race: one quality from the Library, the long run from the last one, easy runs for the rest', () => {
  const result = propose({ athlete: { history: history({ lastRaceDate: day(-3) }) } });
  const quality = result.suggestions.filter((item) => item.kind === 'quality');
  assert.equal(quality.length, 1);
  assert.equal(dayIndex(quality[0].date), 1);
  assert.ok(quality[0].templateId);
  assert.deepEqual(quality[0].target, { mode: 'none' });
  const long = result.suggestions.find((item) => item.kind === 'long');
  assert.equal(long?.km, 17);
  assert.equal(dayIndex(long!.date), 6);
  assert.equal(result.suggestions.reduce((sum, item) => sum + item.km, 0), 56);
  assert.equal(result.targetKm, 70);
  assert.equal(result.proposal?.volumeKm, 56);
  assert.equal(result.proposal?.phase, 'תחזוקה');
  assert.ok(result.suggestions.every((item) => item.kind === 'quality' || item.target.mode === 'none'));
  assert.equal(isProposalReady(result), true);
  assert.ok(result.proposal?.whyLines.includes('שבוע אחרי מירוץ ארוך: אימון איכות קל אחד וארוכה רגילה'));
});

test('no race ahead: two quality sessions, one the week after a race or in a lighter week', () => {
  const qualityOf = (result: ReturnType<typeof propose>) => result.suggestions.filter((item) => item.kind === 'quality').length;
  assert.equal(qualityOf(propose()), 2);
  assert.equal(qualityOf(propose({ athlete: { history: history({ lastRaceDate: day(-10) }) } })), 2);
  assert.equal(qualityOf(propose({ mode: 'light' })), 1);
  // A low volume alone no longer cuts the week to one: only what the coach gave does.
  assert.equal(qualityOf(propose({ athlete: { history: history({ recentWeeksKm: [20, 22, 18] }) } })), 2);
  assert.equal(maintenanceQuality(day(-7), WEEK, false), 1);
  assert.equal(maintenanceQuality(day(-8), WEEK, false), 2);
  assert.equal(maintenanceQuality(day(0), WEEK, false), 2);
});

test('a build week has two quality sessions of different types, not next to each other or to the long run', () => {
  const result = propose({ athlete: { history: history({ nextRace: race(10) }) } });
  const quality = result.suggestions.filter((item) => item.kind === 'quality');
  assert.equal(quality.length, 2);
  assert.notEqual(quality[0].workoutType, quality[1].workoutType);
  const long = result.suggestions.find((item) => item.kind === 'long')!;
  for (const item of quality) {
    assert.ok(Math.abs(dayIndex(item.date) - dayIndex(long.date)) > 1);
  }
  assert.ok(Math.abs(dayIndex(quality[0].date) - dayIndex(quality[1].date)) > 1);
});

test('a quality session the coach already planned counts toward the week', () => {
  const coach: AutofillAssignment = { assignedWorkoutId: 'c1', scheduledDate: day(2), status: 'assigned', workoutType: 'intervals', estimatedDistanceMeters: 12000 };
  const result = propose({ assignments: [coach], athlete: { history: history({ lastRaceDate: day(-3) }) } });
  assert.equal(result.suggestions.filter((item) => item.kind === 'quality').length, 0);
  assert.equal(result.qualityCount, 1);
});

test('modes: no quality drops the sessions, a break proposes nothing, a light week is shorter', () => {
  assert.equal(propose({ mode: 'no_quality' }).suggestions.filter((item) => item.kind === 'quality').length, 0);
  const rest = propose({ mode: 'break' });
  assert.equal(rest.suggestions.length, 0);
  assert.equal(rest.proposal?.mode, 'break');
  const light = propose({ mode: 'light' });
  assert.ok(light.suggestions.reduce((sum, item) => sum + item.km, 0) < 56);
});

test('reported pain or no runs puts the athlete under review: not in approve-all-ready', () => {
  const pain = propose({ athlete: { history: history({ painDates: [day(-2)] }) } });
  assert.equal(pain.proposal?.review.length, 1);
  assert.equal(isProposalReady(pain), false);
  const empty = propose({ athlete: { history: history({ recentWeeksKm: [0, 0, 0], lastLongKm: null }) } });
  assert.ok((empty.proposal?.review.length ?? 0) > 0);
  assert.equal(empty.proposal?.volumeKm, 25);
});

// The coach's rule of 2026-11-28: a B race keeps its week also without a season plan.
test('a B race this week keeps the week: full volume, the race takes one quality session, the later A race still leads', () => {
  const later = { ...race(14, 42.2), date: day(100) };
  const block = { date: day(6), reason: 'race', racePriority: 'B', title: 'מירוץ אייל', distanceKm: 15 } as WeekAutofillAthleteContext['blockedDates'][number];
  const plainWeek = propose({ athlete: { history: history({ nextRace: later }) } });
  const result = propose({ athlete: { blockedDates: [block], history: history({ nextRace: later }) } });
  const quality = (week: ReturnType<typeof propose>) => week.suggestions.filter((item) => item.kind === 'quality').length;
  assert.equal(result.proposal!.phase, plainWeek.proposal!.phase);
  assert.equal(result.proposal!.volumeKm, plainWeek.proposal!.volumeKm);
  assert.equal(quality(result), quality(plainWeek) - 1);
  assert.match(result.proposal!.notes.join(' '), /מירוץ B או C השבוע/);
  assert.equal(withWeekRace(history({ nextRace: later }), [block], WEEK, WEEK)?.nextRace?.date, later.date);
});

test('an A race this week is the race week, even with a later A race ahead', () => {
  const later = { ...race(14, 42.2), date: day(100) };
  const block = { date: day(6), reason: 'race', racePriority: 'A', title: 'מירוץ אייל', distanceKm: 15 } as WeekAutofillAthleteContext['blockedDates'][number];
  const result = propose({ athlete: { blockedDates: [block], history: history({ nextRace: later }) } });
  assert.equal(result.suggestions.some((item) => item.kind === 'long'), false);
  assert.match(result.proposal!.notes.join(' '), /ללא ארוכה השבוע: המירוץ הוא האימון המרכזי/);
  assert.equal(result.proposal!.phase, propose({ athlete: { history: history({ nextRace: race(0) }) } }).proposal!.phase);
  assert.ok(result.proposal!.volumeKm < propose({ athlete: { history: history({ nextRace: later }) } }).proposal!.volumeKm);
  const shown = withWeekRace(history({ nextRace: later }), [block], WEEK, WEEK);
  assert.equal(shown?.nextRace?.title, 'מירוץ אייל');
  assert.equal(shown?.nextRace?.weeksOut, 0);
});

test('a B race as the next race gives direction but no taper and no race week', () => {
  const bRace = (weeksOut: number) => ({ ...race(weeksOut, 10), priority: 'B' });
  assert.equal(proposalPhase(history({ nextRace: bRace(0) })), 'specific');
  assert.equal(proposalPhase(history({ nextRace: bRace(1) })), 'specific');
  assert.equal(proposalPhase(history({ nextRace: bRace(8) })), proposalPhase(history({ nextRace: race(8, 10) })));
  assert.equal(proposalPhase(history({ nextRace: race(0, 10) })), 'race');
  assert.equal(proposalPhase(history({ nextRace: race(1, 10) })), 'taper');
});

test('a race already run, a C race or one without a priority does not turn the week into a race week', () => {
  const later = history({ nextRace: race(14) });
  const block = (index: number, racePriority: string | null) => [{ date: day(index), reason: 'race', racePriority }] as WeekAutofillAthleteContext['blockedDates'];
  assert.equal(withWeekRace(later, block(1, 'B'), WEEK, day(3)), later);
  assert.equal(withWeekRace(later, block(4, 'C'), WEEK, WEEK), later);
  assert.equal(withWeekRace(later, block(4, null), WEEK, WEEK), later);
});

test('a C race on Saturday: no long run the day before, and the note says why', () => {
  const result = propose({ athlete: { restDays: [], blockedDates: [{ date: day(6), reason: 'race', racePriority: 'C' }] as WeekAutofillAthleteContext['blockedDates'] } });
  assert.equal(result.suggestions.some((item) => item.kind === 'long'), false);
  assert.match(result.proposal!.notes.join(' '), /ללא ארוכה השבוע: המירוץ קרוב מדי/);
});

test('race week has no quality session', () => {
  const result = propose({ athlete: { history: history({ nextRace: race(0) }) } });
  assert.equal(result.suggestions.filter((item) => item.kind === 'quality').length, 0);
});

test('race week: one short sharpener at race pace, 3 days before the race (else 4, else 2)', () => {
  const sharpeners = ['5K', '10K', 'HM', 'M'].map((anchor) => ({ ...template(`shp-${anchor}`, 'intervals', 3000, 8), sharpener: anchor }));
  const run = (raceDay: number, distanceKm: number, extra: Partial<WeekAutofillAthleteContext> = {}) => computeWeekProposal({
    athlete: athlete({
      history: history({ nextRace: { date: day(raceDay), title: 'מרוץ', distanceKm, priority: 'A', weeksOut: 0 } }),
      blockedDates: [{ date: day(raceDay), reason: 'race' }],
      ...extra,
    }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
    templates: [...LIBRARY, ...sharpeners],
  }).suggestions.filter((item) => item.kind === 'quality');
  const half = run(6, 21.1);
  assert.equal(half.length, 1);
  assert.equal(half[0].templateId, 'shp-HM');
  assert.equal(half[0].date, day(3));
  assert.match(half[0].why ?? '', /3/);
  assert.equal(run(6, 10, { restDays: [3] })[0]?.date, day(2));
  assert.equal(run(1, 5).length, 0); // the race is too early in the week
  assert.deepEqual([sharpenerAnchor(5), sharpenerAnchor(10), sharpenerAnchor(21.1), sharpenerAnchor(42.2), sharpenerAnchor(null)], ['5K', '10K', 'HM', 'M', '10K']);
  // A sharpener is never a regular ladder step.
  assert.ok(pickOnLadder({ templates: [...LIBRARY, ...sharpeners], workoutType: 'intervals', recent: [], lighter: false })?.sharpener == null);
});

test('each quality pick says why, and the week has its why lines', () => {
  const result = propose({ athlete: { history: history({ recentQuality: [{ date: day(-5), code: 'INT-A', workoutType: 'intervals', sourceTemplateId: 'int-a', executed: true, score: 95 }] }) } });
  const picks = result.suggestions.filter((item) => item.kind === 'quality');
  assert.ok(picks.length > 0);
  assert.ok(picks.every((item) => item.why && item.why.length > 0));
  assert.ok(result.proposal!.whyLines.length >= 3);
  assert.ok(result.proposal!.whyLines.some((line) => line.includes('16')), 'the long-run line names the last long run');
});

test('changing a quality session keeps the others, locks it and rebalances the easy runs', () => {
  const first = propose({ athlete: { history: history({ nextRace: race(9) }) } });
  const picks = first.suggestions.filter((item) => item.kind === 'quality');
  assert.equal(picks.length, 2);
  const locks = editQualityLock(EMPTY_LOCKS, first.suggestions, picks[0].date, { templateId: 'pr-a' });
  const second = propose({ athlete: { history: history({ nextRace: race(9) }) }, locks });
  const after = second.suggestions.filter((item) => item.kind === 'quality');
  assert.deepEqual(after.map((item) => item.templateId), ['pr-a', picks[1].templateId]);
  assert.equal(after[0].locked, true);
  assert.equal(after[1].locked, false);
  assert.ok(!second.suggestions.some((item) => item.kind !== 'quality' && item.date === picks[0].date));
});

test('deleting a quality session leaves its day empty', () => {
  const first = propose({ athlete: { history: history({ lastRaceDate: day(-3) }) } });
  const pick = first.suggestions.find((item) => item.kind === 'quality')!;
  const locks = editQualityLock(EMPTY_LOCKS, first.suggestions, pick.date, null);
  const second = propose({ locks, athlete: { history: history({ lastRaceDate: day(-3) }) } });
  assert.ok(!second.suggestions.some((item) => item.date === pick.date));
  assert.equal(second.suggestions.filter((item) => item.kind === 'quality').length, 0);
});

test('moving a quality session keeps its workout on the new day', () => {
  const first = propose();
  const pick = first.suggestions.find((item) => item.kind === 'quality')!;
  const to = pick.date === day(3) ? day(1) : day(3);
  const second = propose({ locks: editQualityLock(EMPTY_LOCKS, first.suggestions, pick.date, { date: to }) });
  const moved = second.suggestions.find((item) => item.kind === 'quality')!;
  assert.equal(moved.date, to);
  assert.equal(moved.templateId, pick.templateId);
});

test('the builder version of a quality session stays on a move, sets its own km and goes with another workout', () => {
  const first = propose();
  const pick = first.suggestions.find((item) => item.kind === 'quality')!;
  const steps = [{ stepKey: 'k', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 15, durationUnit: 'km', plannedNotes: 'vdot_threshold', repeatCount: null, children: [] }] as never[];
  const custom = { name: 'My version', code: 'TMPO · 15K@T', steps };
  const edited = editQualityLock(EMPTY_LOCKS, first.suggestions, pick.date, { custom });
  const own = propose({ locks: edited }).suggestions.find((item) => item.kind === 'quality')!;
  // A generated code is shown in its current form (the spaces go), as the Library shows it.
  assert.deepEqual([own.code, own.km, own.templateId, own.custom?.steps.length], ['TMPO·15K@T', 15, pick.templateId, 1]);
  const to = pick.date === day(3) ? day(1) : day(3);
  const moved = editQualityLock(edited, [own], pick.date, { date: to });
  assert.equal(moved.quality!.find((item) => item.date === to)?.custom?.steps, steps);
  const swapped = editQualityLock(edited, [own], pick.date, { templateId: 'pr-a' });
  assert.equal(swapped.quality!.find((item) => item.date === pick.date)?.custom, undefined);
});

test('the long run edits in the builder like a quality session: its version stays, sets its km and survives a move (2026-11-28)', () => {
  const first = propose();
  const long = first.suggestions.find((item) => item.kind === 'long')!;
  const steps = [{ stepKey: 'k', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 19, durationUnit: 'km', plannedNotes: 'easy', repeatCount: null, children: [] }] as never[];
  const custom = { name: 'My long', code: 'LR · 19K', steps };
  const edited = editRunLock(EMPTY_LOCKS, first.suggestions, long.date, long.slot, custom);
  const own = propose({ locks: edited }).suggestions.find((item) => item.kind === 'long')!;
  assert.deepEqual([own.date, own.km, own.custom?.steps, own.locked], [long.date, 19, steps, true]);
  const to = long.date === day(5) ? day(4) : day(5);
  const moved = moveSuggestionDay(edited, [own], long.date, to);
  assert.equal(moved.runs.find((item) => item.date === to)?.custom?.steps, steps);
});

test('an easy run edits in the builder too and is approved with its steps, in one apply (2026-12-05)', () => {
  // The owner: "כל הריצות פותחות את הבנאי". An easy suggestion opened the old km form; its builder version must be
  // kept until approve and sent with the apply itself (one push), not as a plain run of its km.
  const first = propose();
  const easy = first.suggestions.find((item) => item.kind === 'easy')!;
  const opened = plainRunSteps(easy);
  assert.deepEqual(opened.map((step) => [step.stepType, step.durationKind, step.durationValue, step.durationUnit]), [['run', 'distance', Math.round(easy.km), 'km']]);
  const strides = { stepKey: 's', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationValue: null, durationUnit: '', plannedNotes: '', repeatCount: 4, children: [
    { stepKey: 's1', stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 100, durationUnit: 'm', plannedNotes: 'fast', repeatCount: null, children: [] },
    { stepKey: 's2', stepType: 'recover', advancementType: 'automatic', durationKind: 'time', durationValue: 60, durationUnit: 'seconds', plannedNotes: '', repeatCount: null, children: [] },
  ] };
  const steps = [...opened, strides] as never[];
  const custom = { name: 'EASY·8K+4 strides', code: 'EASY·8K+4 strides', steps, notes: 'Relaxed' };
  const edited = editRunLock(EMPTY_LOCKS, first.suggestions, easy.date, easy.slot, custom);
  const own = propose({ locks: edited }).suggestions.find((item) => item.date === easy.date && item.slot === easy.slot)!;
  assert.deepEqual([own.kind, own.custom?.steps, own.locked], ['easy', steps, true]);
  const sent = toApplyRun(own);
  assert.deepEqual([sent.kind, sent.code, sent.steps, sent.notes], ['easy', 'EASY·8K+4 strides', steps, 'Relaxed']);
  assert.ok(sent.description && sent.description.length > 0);
  // Not edited: the plain run of its km, as before.
  assert.equal(toApplyRun(easy).steps, undefined);
});

test('a plain suggested run by heart rate says its band in the description (2026-12-18)', () => {
  const run = toApplyRun({ id: 'x', date: '2026-12-22', km: 8, kind: 'easy', slot: 'single', target: { mode: 'hr', hrLow: 125, hrHigh: 130 } } as Parameters<typeof toApplyRun>[0]);
  assert.equal(run.steps, undefined);
  assert.match(run.description ?? '', /^ריצה קלה/);
  assert.match(run.description ?? '', /8 ק"מ בדופק ⁨?125-130 bpm/);
});

test('a hill version saved in the draft with ↓ on the jog between blocks comes back with the fixed code (2026-11-21)', () => {
  const first = propose();
  const pick = first.suggestions.find((item) => item.kind === 'quality')!;
  const step = (stepType: string, value: number, unit: string, children: never[] = []) =>
    ({ stepKey: `${stepType}${value}${unit}`, stepType, advancementType: 'automatic', durationKind: unit === 'repeat' ? '' : 'time', durationValue: unit === 'repeat' ? null : value, durationUnit: unit === 'repeat' ? '' : unit, plannedNotes: stepType === 'run' ? 'fast' : '', repeatCount: unit === 'repeat' ? value : null, children }) as never;
  const steps = [
    step('warmup', 20, 'minutes'),
    step('repeat', 6, 'repeat', [step('run', 45, 'seconds'), step('recover', 75, 'seconds')]),
    step('recover', 5, 'minutes'),
    step('repeat', 6, 'repeat', [step('run', 30, 'seconds'), step('recover', 75, 'seconds')]),
    step('cooldown', 10, 'minutes'),
  ] as never[];
  const custom = { name: 'Michael hills', code: 'HILL·6×(45s@fast+75s↓)+5m↓›6×(30s@fast+75s↓)', steps };
  const own = propose({ locks: editQualityLock(EMPTY_LOCKS, first.suggestions, pick.date, { custom }) }).suggestions.find((item) => item.kind === 'quality')!;
  assert.ok(own.custom?.code.includes('+5m›') && !own.custom.code.includes('5m↓'), own.custom?.code);
  assert.equal(own.code, own.custom?.code);
});

test('levels come from the numbers: the workout from Daniels work time, the athlete from recent km', () => {
  // Work time: the test workouts run at 5:00/km; I is 35m of work at most.
  assert.equal(templateLevel(template('i1', 'intervals', 2000)), 'beginner');
  assert.equal(templateLevel(template('i2', 'intervals', 4000)), 'intermediate');
  assert.equal(templateLevel(template('i3', 'intervals', 6000)), 'advanced');
  assert.equal(templateLevel(template('t1', 'threshold', 8000)), 'intermediate');
  assert.deepEqual([athleteLevel(null), athleteLevel(20), athleteLevel(30), athleteLevel(60)], ['beginner', 'beginner', 'intermediate', 'advanced']);
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500), template('i4', 'intervals', 6000), template('i5', 'intervals', 6900)];
  // First time: the athlete's level starts at its first step.
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', noFloor: true, recent: [], lighter: false, level: 'beginner' })?.templateId, 'i1');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', noFloor: true, recent: [], lighter: false, level: 'intermediate' })?.templateId, 'i2');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', noFloor: true, recent: [], lighter: false, level: 'advanced' })?.templateId, 'i4');
  // A beginner climbs into intermediate, not straight to advanced.
  const done = (id: string) => [-12, -5].map((at) => ({ date: day(at), code: id, workoutType: 'intervals', sourceTemplateId: id, executed: true, score: 95 }));
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', noFloor: true, recent: done('i2'), lighter: false, level: 'beginner' })?.templateId, 'i3');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', noFloor: true, recent: done('i3'), lighter: false, level: 'beginner' })?.templateId, 'i3');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', noFloor: true, recent: done('i3'), lighter: false, level: 'intermediate' })?.templateId, 'i4');
  // Without noFloor the 10-minute first step goes up to 12+ (r-floor): i2, 3000 m at 5:00 is 15m of work.
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: [], lighter: false, level: 'beginner' })?.templateId, 'i2');
});

test('run/walk athletes: three run/walk sessions a week (r-runwalk), one step up the ladder when the last was run', () => {
  const ladder = [0, 1, 2].map((step) => ({ ...template(`rw-${step}`, 'runwalk', 3000, 4), runwalkStep: step }));
  const recent = (id: string, executed: boolean, score: number | null = 90) => [{ date: day(-5), code: id.toUpperCase(), workoutType: 'runwalk', sourceTemplateId: id, executed, score }];
  assert.equal(isRunwalkAthlete(history()), false);
  assert.equal(isRunwalkAthlete(history({ recentQuality: recent('rw-0', true) })), true);
  // The coach marked the ladder as finished (2026-11-28): a runner from now on.
  assert.equal(isRunwalkAthlete(history({ recentQuality: recent('rw-0', true) }), true), false);
  assert.equal(runwalkPick({ templates: ladder, recent: [], lighter: false })?.template.templateId, 'rw-0');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-0', true), lighter: false })?.template.templateId, 'rw-1');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-1', false), lighter: false })?.template.templateId, 'rw-1');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-1', true, 50), lighter: false })?.template.templateId, 'rw-1');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-2', true), lighter: false })?.template.templateId, 'rw-2');
  // In the week: three run/walk sessions instead of quality, the step below first, a day between, no easy or long runs.
  const result = computeWeekProposal({
    athlete: athlete({ history: history({ recentWeeksKm: [12, 14, 13], lastLongKm: 5, recentQuality: recent('rw-0', true) }) }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
    templates: [...LIBRARY, ...ladder],
  });
  assert.deepEqual(result.suggestions.map((item) => [item.kind, item.templateId]), [['quality', 'rw-0'], ['quality', 'rw-1'], ['quality', 'rw-1']]);
  const days = result.suggestions.map((item) => dayIndex(item.date));
  for (let index = 1; index < days.length; index += 1) assert.ok(days[index] - days[index - 1] >= 2, days.join());
  assert.match(result.suggestions[0].why ?? '', /מדרגה אחת מתחת, לפתיחת השבוע/);
  assert.equal(result.suggestedKm, Math.round(result.suggestions.reduce((sum, item) => sum + item.km, 0) * 10) / 10);
  assert.equal(result.proposal?.volumeKm, result.suggestedKm);
});

// Regression 2026-11-21: an athlete running 15–22 minutes without a walk in the coach's own sessions (not on the
// ladder) was offered the ladder's first step, 15 × (30s run + 90s walk).
test('run/walk athletes are placed by the running they did, not only by a ladder workout', () => {
  const runs = [30, 60, 600, 960, 1320, 1800, 2400];
  const ladder = runs.map((seconds, step) => ({ ...template(`rw-${step}`, 'runwalk', 3000, 4), runwalkStep: step, longestRunSeconds: seconds }));
  const own = (date: number, longest: number, executed = true, type = 'runwalk') => ({ date: day(date), code: `OWN-${date}`, workoutType: type, sourceTemplateId: `own-${date}`, executed, score: null, longestRunSeconds: longest });
  const chen = [own(-9, 900), own(-7, 600), own(-4, 1320, true, 'fartlek'), own(-2, 900, false), own(-1, 1080)];
  // 22 minutes run without a walk → the step above the 22-minute one: 30 minutes non-stop, never the first step.
  const pick = runwalkPick({ templates: ladder, recent: chen, lighter: false });
  assert.equal(pick?.template.templateId, 'rw-5');
  assert.match(pick!.why, /22/);
  // A lighter week stays on the step of what was run.
  assert.equal(runwalkPick({ templates: ladder, recent: chen, lighter: true })?.template.templateId, 'rw-4');
  // The latest session not run: the same step, not above it.
  assert.equal(runwalkPick({ templates: ladder, recent: [...chen, own(0, 1800, false)], lighter: false })?.template.templateId, 'rw-4');
  // A ladder workout above the athlete's own running keeps the ladder's own rule.
  const onLadder = [own(-4, 600), { date: day(-1), code: 'RW-5', workoutType: 'runwalk', sourceTemplateId: 'rw-5', executed: true, score: 90, longestRunSeconds: 1800 }];
  assert.equal(runwalkPick({ templates: ladder, recent: onLadder, lighter: false })?.template.templateId, 'rw-6');
  // Nothing known about the running: the first step, as before.
  assert.equal(runwalkPick({ templates: ladder, recent: [own(-1, 0)], lighter: false })?.template.templateId, 'rw-0');
  // Two done sessions of 30 minutes without a walk: no longer a run/walk athlete.
  assert.equal(isRunwalkAthlete(history({ recentQuality: chen })), true);
  assert.equal(isRunwalkAthlete(history({ recentQuality: [...chen, own(1, 1800), own(2, 1900)] })), false);
  assert.equal(isRunwalkAthlete(history({ recentQuality: [...chen, own(1, 1800), own(2, 1900, false)] })), true);
});

test('the code is the one the Library shows: an old generated code gets its paces back', () => {
  const steps = [{ stepKey: 's1', stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 25, durationUnit: 'minutes', plannedNotes: 'vdot_threshold', repeatCount: null, children: [] }];
  const [template] = toProposalTemplates([{ templateId: 't', name: 'Tempo', code: 'TMPO·25m', workoutType: 'tempo', steps }], {});
  assert.equal(template.code, 'TMPO·25m@T');
});

test('the Library tags a quality workout with the level the proposal gives it, and nothing on an easy run', () => {
  const steps = [{ stepKey: 's1', stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 25, durationUnit: 'minutes', plannedNotes: 'vdot_threshold', repeatCount: null, children: [] }];
  const [template] = toProposalTemplates([{ templateId: 't', name: 'Tempo', workoutType: 'tempo', steps }], {});
  assert.equal(workoutLevel('tempo', steps, {}), templateLevel(template));
  assert.equal(workoutLevel('easy', steps, {}), null);
});

test('caps follow Daniels in work time: the smaller of the fixed cap and a share of the weekly running time', () => {
  assert.equal(weeklyMinutes(50, 300), 250);
  assert.equal(weeklyMinutes(30), 180);
  assert.equal(weeklyMinutes(null), null);
  assert.equal(typeCapSeconds('intervals', { weeklyMinutes: 300 }), 1440);
  assert.equal(typeCapSeconds('intervals', { weeklyMinutes: 500 }), 2100);
  assert.equal(typeCapSeconds('repetitions', { weeklyMinutes: 240 }), 720);
  assert.equal(typeCapSeconds('threshold', { weeklyMinutes: 300 }), 1800);
  assert.equal(typeCapSeconds('intervals'), 2100);
  assert.equal(typeCapSeconds('intervals', { weeklyMinutes: 300, factor: 1.3 }), 1872);
  // 300 minutes a week: 18m of I work is three quarters of the cap.
  assert.equal(templateLevel(template('i', 'intervals', 3600), { weeklyMinutes: 300 }), 'advanced');
  assert.equal(templateLevel(template('i', 'intervals', 3600)), 'intermediate');
  // Amit: 7 km of tempo at 5:03 is 35m of work, at 30 km a week (6:30) still within a high step, not off the scale.
  const tempo = { ...template('t7', 'tempo', 7000), mainSeconds: 7 * 303 };
  assert.equal(Math.round(typeCapSeconds('tempo', { weeklyMinutes: weeklyMinutes(30, 390), factor: 1.3 }) / 60), 25);
  assert.equal(templateLevel(tempo, { weeklyMinutes: weeklyMinutes(30, 390), factor: 1.3 }), 'advanced');
});

test('the cap factor is learned from the coach\'s own sessions: the median against Daniels, ×1.3 under 2 of them', () => {
  const minutes = weeklyMinutes(30, 390);
  const tempo = { ...template('t7', 'tempo', 7000), mainSeconds: 7 * 303 };
  const intervals = { ...template('i5', 'intervals', 5000), mainSeconds: 5 * 270 };
  const session = (id: string, type: string, daysAgo: number) => ({ date: day(-daysAgo), code: id, workoutType: type, sourceTemplateId: id, executed: true, score: 90 });
  assert.deepEqual(learnedCapFactor([], [tempo], minutes), { factor: 1.3, sessions: 0 });
  assert.deepEqual(learnedCapFactor([session('t7', 'tempo', 9)], [tempo], minutes), { factor: 1.3, sessions: 1 });
  // Tempo 35m against 19.5m (×1.81) and intervals 22.5m against 15.6m (×1.44): the median ×1.63.
  assert.deepEqual(learnedCapFactor([session('t7', 'tempo', 9), session('i5', 'intervals', 4)], [tempo, intervals], minutes), { factor: 1.63, sessions: 2 });
  // Never above ×2 or below ×0.8.
  const huge = { ...template('t9', 'tempo', 12000), mainSeconds: 3600 };
  assert.equal(learnedCapFactor([session('t9', 'tempo', 9), session('t9', 'tempo', 2)], [huge], minutes).factor, 2);
  const tiny = { ...template('t1', 'tempo', 1000), mainSeconds: 300 };
  assert.equal(learnedCapFactor([session('t1', 'tempo', 9), session('t1', 'tempo', 2)], [tiny], minutes).factor, 0.8);
  // An approved proposal is not the coach's own pick: it does not teach the cap.
  assert.deepEqual(learnedCapFactor([session('t7', 'tempo', 9), { ...session('i5', 'intervals', 4), fromProposal: true }], [tempo, intervals], minutes), { factor: 1.3, sessions: 1 });
});

test('a tempo with under 1 km of work is not proposed (saved with the wrong main step)', () => {
  const step = (type: string, value: number, unit: string, notes: string) => ({ stepKey: `${type}${value}`, stepType: type, advancementType: 'automatic', durationKind: 'distance', durationValue: value, durationUnit: unit, plannedNotes: notes, repeatCount: null, children: [] });
  const shape = (main: ReturnType<typeof step>) => [step('warmup', 2, 'km', 'vdot_easy'), main, step('cooldown', 2, 'km', 'vdot_easy')];
  const pool = toProposalTemplates([
    { templateId: 'broken', name: 'TMPO·200@5K', workoutType: 'tempo', steps: shape(step('run', 200, 'meters', 'vdot_5k')) },
    { templateId: 'fine', name: 'TMPO·5K@T', workoutType: 'tempo', steps: shape(step('run', 5, 'km', 'vdot_threshold')) },
    { templateId: 'strides', name: 'INT·200', workoutType: 'intervals', steps: shape(step('run', 200, 'meters', 'vdot_5k')) },
  ], {});
  assert.deepEqual(pool.map((item) => item.templateId), ['fine', 'strides']);
});

test('the long run mostly finishes faster: one with the last km at M; in a lighter week the plain long run of the Library', () => {
  const finish = (km: number): ProposalTemplate => ({ ...template(`lng-${km}`, 'long', Math.round(km * 0.25) * 1000, km), code: `LONG · ${km}K`, longFinish: 'M' });
  const plain = (km: number): ProposalTemplate => ({ ...template(`lng-easy-${km}`, 'long', km * 1000, km), code: `LNG · ${km}K@E`, longEasy: true });
  const templates = [...LIBRARY, ...Array.from({ length: 25 }, (_, index) => finish(8 + index)), ...Array.from({ length: 25 }, (_, index) => plain(8 + index))];
  const long = (mode?: 'light') => computeWeekProposal({ athlete: athlete(), assignments: [], weekStart: WEEK, today: WEEK, templates, mode })
    .suggestions.find((item) => item.kind === 'long')!;
  const normal = long();
  assert.equal(normal.templateId, `lng-${Math.round(normal.km)}`);
  assert.match(normal.why ?? '', /סיום מהיר/);
  const light = long('light');
  assert.equal(light.templateId, `lng-easy-${Math.round(light.km)}`);
  assert.equal(light.workoutType, 'long');
  assert.equal(light.code, `LNG · ${Math.round(light.km)}K@E`);
  assert.match(light.why ?? '', /בקצב קל/);
});

test('the long run is never one of the easy runs: a Library workout with the proposal pool, also when the coach edited its km', () => {
  const pool = proposalPool([], { anchors: null, thresholdPaceSeconds: null });
  const run = (extra: Partial<Parameters<typeof computeWeekProposal>[0]> = {}) =>
    computeWeekProposal({ athlete: athlete(), assignments: [], weekStart: WEEK, today: WEEK, templates: pool, ...extra });
  for (const mode of [undefined, 'light', 'no_quality'] as const) {
    const long = run({ mode }).suggestions.find((item) => item.kind === 'long');
    assert.ok(long, `a long run in mode ${mode}`);
    assert.ok(long!.templateId, 'from the Library or the catalog');
    assert.equal(long!.workoutType, 'long');
    assert.ok(long!.code, 'with its code');
  }
  const first = run().suggestions.find((item) => item.kind === 'long')!;
  const edited = run({ locks: { runs: [{ ...first, km: first.km + 2, templateId: undefined, code: undefined, name: undefined, why: undefined }], skipDates: [] } })
    .suggestions.find((item) => item.kind === 'long')!;
  assert.equal(edited.locked, true);
  assert.equal(edited.km, first.km + 2);
  assert.ok(edited.templateId, 'the edited long run gets the workout of its km');
  assert.equal(edited.workoutType, 'long');
});

test('the catalog has a plain long run per whole km, 8 to 32, at easy pace', () => {
  const list = longEasyCandidates();
  assert.equal(list.length, 25);
  assert.deepEqual(list.map((item) => item.km), Array.from({ length: 25 }, (_, index) => 8 + index));
  for (const item of list) {
    assert.equal(item.workoutType, 'long');
    assert.ok(item.templateId.startsWith('catalog:'));
    assert.ok(item.steps.length > 0);
  }
  assert.ok(proposalLongEasies().every((item) => item.longEasy && item.km === item.mainVolume / 1000));
  assert.ok(allCatalogCandidates().some((item) => item.templateId === list[0].templateId));
});

test('the work leaves the recoveries out: 8×(2m@I/2m) is 16 minutes at I', () => {
  const anchors = { vdot: 63, isProvisional: false, easy: 270, easyFast: 250, marathon: 213, half: 205, tenK: 199, fiveK: 192, threshold: 196, interval: 182, repetition: 168 };
  const steps = [{
    stepKey: 'r', stepType: 'repeat', advancementType: 'automatic', durationKind: '', durationValue: null, durationUnit: '', plannedNotes: '', repeatCount: 8,
    children: [
      { stepKey: 'w', stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 2, durationUnit: 'minutes', plannedNotes: 'vdot_interval', repeatCount: null, children: [] },
      { stepKey: 'j', stepType: 'recovery', advancementType: 'automatic', durationKind: 'time', durationValue: 2, durationUnit: 'minutes', plannedNotes: 'vdot_easy', repeatCount: null, children: [] },
    ],
  }];
  const [item] = toProposalTemplates([{ templateId: 'f', name: 'F', workoutType: 'fartlek', steps }], { anchors });
  // 8 × 120 s at 3:02/km ≈ 5.3 km; the jogs would have added 3.6 km.
  assert.ok(item.mainVolume > 5200 && item.mainVolume < 5350, String(item.mainVolume));
});

test('a session changed before it was sent climbs from its own work, not from its source (Chen 2026-12-02)', () => {
  // 5:00/km: i1 10m, i2 15m, i3 22.5m, i4 30m, i5 34.5m of work.
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500), template('i4', 'intervals', 6000), template('i5', 'intervals', 6900)];
  const sent = (code: string, runSeconds?: number) => [-12, -5].map((at) => ({ date: day(at), code, workoutType: 'intervals', sourceTemplateId: 'i4', executed: true, score: 95, runSeconds }));
  const pick = (recent: ReturnType<typeof sent>) => pickOnLadder({ templates: ladder, workoutType: 'intervals', recent, lighter: false, level: 'intermediate', weeklyKm: 80 })?.templateId;
  // Built from i4 but cut to 15m of work: one step above 15m, not above 30m.
  assert.equal(pick(sent('I·6×(3M/2M)', 900)), 'i3');
  // The same work written another way is still i4.
  assert.equal(pick(sent('I4 · WRITTEN OTHERWISE', 1800)), 'i5');
  // No work to go by: start again from the level.
  assert.equal(pick(sent('I·6×(3M/2M)')), 'i2');
});

test('a session the coach built by hand: the ladder goes on from the step nearest its work', () => {
  // 5:00/km: i1 10m, i2 15m, i3 22.5m, i4 30m, i5 34.5m of work.
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500), template('i4', 'intervals', 6000), template('i5', 'intervals', 6900)];
  const own = (runSeconds?: number) => [{ date: day(-5), code: 'INTV·6×(1K@T+1m)', workoutType: 'intervals', executed: true, score: 95, runSeconds }];
  const pick = (recent: ReturnType<typeof own>) => pickOnLadder({ templates: ladder, workoutType: 'intervals', recent, lighter: false, level: 'intermediate', weeklyKm: 80 });
  // 30m of work by hand, run well: one step above i4, not the level's first step.
  assert.equal(pick(own(1800))?.templateId, 'i5');
  // No work to go by: the level, as before.
  assert.equal(pick(own())?.templateId, 'i2');
  // The season pick reads it too.
  assert.equal(lastOfType(own(1800), 'intervals', undefined, ladder)?.templateId, 'i4');
  assert.equal(lastOfType(own(1800), 'intervals', undefined), null);
});

test('a step down from above the cap lands within the cap; the same step stays', () => {
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500), template('i4', 'intervals', 6000), template('i5', 'intervals', 6900)];
  // 40 km a week: the I cap is 19.2m of work, i2 is the top. The last one was i5 and was not run: a step down to i4 is still above it.
  const recent = [{ date: day(-5), code: 'I5', workoutType: 'intervals', sourceTemplateId: 'i5', executed: false }];
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent, lighter: false, level: 'advanced', weeklyKm: 40 })?.templateId, 'i2');
  // Run at 80%: the athlete holds the size they ran, above the cap or not.
  const held = [{ ...recent[0], executed: true, score: 80 }];
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: held, lighter: false, level: 'advanced', weeklyKm: 40 })?.templateId, 'i5');
});

test('a step up never goes above the cap for the type', () => {
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500)];
  const done = (id: string) => [-12, -5].map((at) => ({ date: day(at), code: id, workoutType: 'intervals', sourceTemplateId: id, executed: true, score: 98 }));
  // 40 km a week (240m at 6:00): the I cap is 19.2m of work, so i3 (22.5m) is out of reach.
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i2'), lighter: false, level: 'advanced', weeklyKm: 40 })?.templateId, 'i2');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i2'), lighter: false, level: 'advanced', weeklyKm: 80 })?.templateId, 'i3');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: [], lighter: false, level: 'advanced', weeklyKm: 40 })?.templateId, 'i2');
  // The factor ×1.3 lifts it to 25m: i3 is in reach.
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i2'), lighter: false, level: 'advanced', cap: { weeklyMinutes: 240, factor: 1.3 } })?.templateId, 'i3');
});

test('a C race is run through: no phases from it, and in its week it takes one quality session\'s place', () => {
  const cRace = { ...race(1, 10), priority: 'C' };
  assert.equal(isGoalRace(cRace), false);
  assert.equal(isGoalRace(race(1, 10)), true);
  assert.equal(proposalPhase(history({ nextRace: cRace })), 'maintenance');
  const quality = (result: ReturnType<typeof propose>) => result.suggestions.filter((item) => item.kind === 'quality').length;
  assert.equal(quality(propose()), 2);
  const withRace = propose({ athlete: { blockedDates: [{ date: day(3), reason: 'race', racePriority: 'C' }] as WeekAutofillAthleteContext['blockedDates'], history: history({ nextRace: { ...race(0, 10), date: day(3), priority: 'C' } }) } });
  assert.equal(quality(withRace), 1);
  assert.match(withRace.proposal!.notes.join(' '), /מירוץ B או C השבוע/);
});

test('two quality sessions a week, or as many as the coach gave lately to an athlete he still builds up', () => {
  const session = (offset: number, workoutType: string) => ({ date: day(offset), code: 'x', workoutType, sourceTemplateId: null, executed: true, score: 90 });
  const quality = (weeks: number[], recentQuality: WeekProposalHistory['recentQuality'] = []) => propose({ athlete: { targetKm: 120, history: history({ recentWeeksKm: weeks, nextRace: race(14), recentQuality }) } })
    .suggestions.filter((item) => item.kind === 'quality').length;
  // The coach's rule (2026-12-02): two in the base phase too, whatever the volume.
  assert.equal(quality([34, 36, 33]), 2);
  assert.equal(quality([42, 44, 41]), 2);
  // A beginner the coach gives one quality session a week (+ easy and long runs): one.
  const oneAWeek = [session(-3, 'fartlek'), session(-5, 'easy'), session(-1, 'long'), session(-10, 'progression'), session(-8, 'long'), session(-17, 'intervals')];
  assert.equal(quality([20, 22, 18], oneAWeek), 1);
  // Once he gives two in a week, the proposal follows.
  assert.equal(quality([20, 22, 18], [...oneAWeek, session(-6, 'tempo')]), 2);
});

test('ownQualityCount: the most quality sessions of one of the last 4 weeks, approved proposals and run/walk left out', () => {
  const session = (offset: number, workoutType: string, fromProposal = false) => ({ date: day(offset), code: 'x', workoutType, sourceTemplateId: null, executed: true, fromProposal });
  assert.equal(ownQualityCount([], WEEK), null);
  assert.equal(ownQualityCount([session(-2, 'tempo'), session(-4, 'progression'), session(-9, 'intervals')], WEEK), 2);
  assert.equal(ownQualityCount([session(-2, 'easy'), session(-1, 'long')], WEEK), 1);
  assert.equal(ownQualityCount([session(-2, 'runwalk'), session(-4, 'runwalk')], WEEK), 1);
  // Older than 4 weeks: not read.
  assert.equal(ownQualityCount([session(-30, 'tempo'), session(-31, 'tempo')], WEEK), null);
  assert.equal(ownQualityCount([session(-2, 'tempo'), session(-4, 'intervals', true)], WEEK), 1);
});

test('the volume starts from the strongest of the 3 weeks, so a break does not pull it down', () => {
  const volume = proposalVolume({ history: history({ recentWeeksKm: [63, 32, 5] }), targetKm: 120, phase: 'base', mode: 'normal' });
  assert.deepEqual(volume, { km: 68, deload: false, averageKm: 63 });
});

test("the coach's most given type leads, then the goal race's order", () => {
  const intervals = (offset: number) => ({ date: day(offset), code: 'x', workoutType: 'intervals', sourceTemplateId: null, executed: true, score: 90 });
  assert.deepEqual(typeOrder(['tempo', 'progression', 'fartlek'], [intervals(-10), intervals(-17)], WEEK), ['intervals', 'tempo', 'progression', 'fartlek']);
  // One session is not a habit yet.
  assert.deepEqual(typeOrder(['tempo', 'progression'], [intervals(-10)], WEEK), ['tempo', 'progression']);
  // Two approved proposals are the proposal's habit, not the coach's.
  assert.deepEqual(typeOrder(['tempo', 'progression'], [{ ...intervals(-10), fromProposal: true }, { ...intervals(-17), fromProposal: true }], WEEK), ['tempo', 'progression']);
  // Done last week too: the coach's own type stays first, the goal race's type done last week goes last.
  const tempo = { ...intervals(-4), workoutType: 'tempo' };
  assert.deepEqual(typeOrder(['tempo', 'progression'], [intervals(-3), intervals(-10), tempo], WEEK), ['intervals', 'progression', 'tempo']);
});

test('types follow the goal race; a type done last week goes after the others', () => {
  const tempo = { date: day(-3), code: 'x', workoutType: 'tempo', sourceTemplateId: null, executed: true, score: 90 };
  assert.deepEqual(typeOrder(['tempo', 'progression', 'intervals'], [], WEEK), ['tempo', 'progression', 'intervals']);
  assert.deepEqual(typeOrder(['tempo', 'progression', 'intervals'], [tempo], WEEK), ['progression', 'intervals', 'tempo']);
  // Two weeks ago does not count.
  assert.deepEqual(typeOrder(['tempo', 'intervals'], [{ ...tempo, date: day(-10) }], WEEK), ['tempo', 'intervals']);
});

test('in the specific phase the ladder keeps to the goal race pace when it has 2+ workouts at it', () => {
  const ladder = [
    { ...template('t-t', 'tempo', 3000), code: 'TMPO · 3K@T' },
    { ...template('t-hm1', 'tempo', 5000), code: 'TMPO · 5K@HM' },
    { ...template('t-hm2', 'tempo', 8000), code: 'TMPO · 8K@HM' },
  ];
  const at = (racePace?: string) => pickOnLadder({ templates: ladder, workoutType: 'tempo', recent: [], lighter: false, level: 'beginner', racePace })?.templateId;
  assert.equal(at('HM'), 't-hm1');
  assert.equal(at('10K'), 't-t');
  assert.equal(at(), 't-t');
});

const feedback = (date: string, pain = false, painLevel: number | null = null, painRegions: string[] = []) => ({ date, rpe: 5, pain, painLevel, painRegions });

test('pain: a single mild report followed by a pain-free run is a note, not a lighter week', () => {
  const past = history({ painDates: [day(-8)], recentFeedback: [feedback(day(-8), true, 1, ['glute_l']), feedback(day(-6)), feedback(day(-3))] });
  assert.equal(painEffect(past)?.counts, false);
  const result = propose({ athlete: { history: past } });
  assert.equal(result.proposal?.review.length, 0);
  assert.equal(result.proposal?.notes.length, 1);
  assert.match(result.proposal!.notes[0], /ישבן שמאל/);
  // The latest feedback, a level 2+ report or two pain days still count.
  assert.equal(painEffect(history({ recentFeedback: [feedback(day(-6)), feedback(day(-2), true, 1)] }))?.counts, true);
  assert.equal(painEffect(history({ recentFeedback: [feedback(day(-6), true, 2), feedback(day(-2))] }))?.counts, true);
  assert.equal(painEffect(history({ recentFeedback: [feedback(day(-8), true), feedback(day(-6), true), feedback(day(-2))] }))?.counts, true);
  // An older server without the feedback list: any pain day counts.
  assert.equal(painEffect(history({ painDates: [day(-2)] }))?.counts, true);
  assert.equal(painEffect(history()), null);
});

test('a step down says why: the pain report with its date and place, not just "a lighter week"', () => {
  const recentQuality = [{ date: day(-5), code: 'INT-B', workoutType: 'intervals', sourceTemplateId: 'int-b', executed: true, score: 80 }];
  const result = propose({ athlete: { history: history({ recentQuality, recentFeedback: [feedback(day(-2), true, 1, ['glute_l'])] }) } });
  assert.match(result.proposal!.review[0], /ישבן שמאל/);
  const why = result.suggestions.filter((item) => item.kind === 'quality').map((item) => item.why ?? '').join(' | ');
  assert.match(why, /מדרגה אחת למטה: דיווח כאב ב-/);
  assert.doesNotMatch(why, /שבוע קל יותר/);
});

test('a coach session saved without a type still counts: its Library workout, code or name says it', () => {
  const recentQuality = [
    { date: day(-12), code: '', workoutType: '', sourceTemplateId: 'i2', executed: true, score: 0.95 },
    { date: day(-9), code: 'TMPO·25m@T', workoutType: '', sourceTemplateId: null, executed: true, score: 80 },
    { date: day(-6), code: '', workoutType: 'other', sourceTemplateId: null, executed: false, score: null, name: 'Fartlek 30Min' },
  ];
  const read = readableHistory(history({ recentQuality }), [template('i2', 'intervals', 3000)])!;
  assert.deepEqual(read.recentQuality.map((item) => [item.workoutType, item.score]), [['intervals', 95], ['tempo', 80], ['fartlek', null]]);
  // The ladder now remembers the coach's intervals: 95% last time is a step up.
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 3900)];
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: read.recentQuality, lighter: false, weeklyKm: 80 })?.templateId, 'i3');
});

test('a new athlete with no runs gets a careful first week, never the target split over two days (QA R1)', () => {
  // Only Tuesday and Wednesday are free, the coach's target is 54 km: the old engine proposed 27 + 27.
  const result = computeWeekProposal({
    athlete: athlete({
      targetKm: 54,
      restDays: [0, 1, 4, 5, 6],
      easyTarget: { mode: 'none', easySlowPaceSeconds: null, vdot: null, hrLow: null, hrHigh: null, maxHr: null },
      history: history({ recentWeeksKm: [0, 0, 0], lastLongKm: null }),
    }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
    templates: LIBRARY,
  });
  const runs = result.suggestions;
  assert.ok(runs.length > 0);
  assert.ok(runs.every((run) => run.km <= 15), runs.map((run) => run.km).join(','));
  assert.ok(runs.filter((run) => run.kind === 'easy').every((run) => run.km <= 10));
  assert.ok(runs.reduce((sum, run) => sum + run.km, 0) <= 25);
  assert.ok(result.proposal?.notes.some((note) => note.includes('שבוע ראשון של 25')));
  assert.equal(result.warnings.some((item) => item.code === 'cannot_place'), false);
});

test('a new athlete with free days gets at most 25 km, easy runs of 60 minutes at their pace', () => {
  const result = computeWeekProposal({
    athlete: athlete({ targetKm: 60, history: history({ recentWeeksKm: [], lastLongKm: null }) }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
    templates: LIBRARY,
  });
  const total = result.suggestions.reduce((sum, run) => sum + run.km, 0);
  assert.ok(total <= 25 && total > 0, String(total));
  // 335 s/km: 60 minutes = 10 km, 90 minutes = 16 km.
  assert.ok(result.suggestions.filter((run) => run.kind === 'easy').every((run) => run.km <= 10));
  assert.ok(result.suggestions.filter((run) => run.kind === 'long').every((run) => run.km <= 16));
});

test('a new athlete the context sends with no history at all still gets the first-week caps (QA R1, round 2b)', () => {
  // The screen skipped the proposal engine when `history` was missing, and the plain autofill split 54 km.
  const result = firstWeekAutofill({
    athlete: athlete({ targetKm: 54, restDays: [0, 1, 4, 5, 6], history: undefined }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
  });
  const runs = result.suggestions;
  assert.ok(runs.length > 0);
  assert.ok(runs.reduce((sum, run) => sum + run.km, 0) <= 25, runs.map((run) => run.km).join(','));
  assert.ok(runs.every((run) => run.km <= 16), runs.map((run) => run.km).join(','));
});

test('a run written as an offset from the old comfortable pace is never proposed, a float at T+40s still is', () => {
  const run = (plannedNotes: string, durationValue = 15) => ({ stepType: 'run', durationKind: 'time', durationValue, durationUnit: 'minutes', plannedNotes });
  const set = (work: ReturnType<typeof run>, recovery: object) => [{ stepType: 'repeat', repeatCount: 2, children: [work, recovery] }] as never;
  const stand = { stepType: 'rest', durationKind: 'time', durationValue: 3, durationUnit: 'minutes', plannedNotes: 'walk' };
  const float = { stepType: 'recover', durationKind: 'time', durationValue: 3, durationUnit: 'minutes', plannedNotes: 'pace +40s' };
  const pool = toProposalTemplates([
    { templateId: 'old', name: 'TMPO·2×(15m+3mS)', workoutType: 'tempo', steps: set(run('pace -50s'), stand) },
    { templateId: 'anchor', name: 'TMPO·2×(15m@T+3mS)', workoutType: 'tempo', steps: set(run('vdot_threshold'), stand) },
    { templateId: 'float', name: 'TMPO·2×(15m@T+3m)', workoutType: 'tempo', steps: set(run('vdot_threshold'), float) },
  ], { thresholdPaceSeconds: 230 });
  assert.deepEqual(pool.map((item) => item.templateId), ['anchor', 'float']);
});

// ---------------------------------------------------------------- the week from the season plan (2026-11-07)

const seasonWeek = (extra: Partial<WeekProposalSeason> = {}): WeekProposalSeason => ({
  weekNumber: 7,
  totalWeeks: 24,
  phase: 'build',
  deload: false,
  recovering: false,
  postRace: false,
  raceName: 'Seville',
  raceDate: '2027-04-25',
  raceDistanceKm: 42.2,
  plannedKm: 66,
  longKm: 22,
  longRun: 'fast_finish',
  longRunPace: 'M',
  longFastKm: 6,
  marathonKmInLong: 6,
  halfMarathonKmInLong: null,
  keySession: 'tempo_t',
  keySessionKm: 8,
  keySessionDay: 1,
  secondSession: 'intervals_10k',
  secondSessionKm: 5,
  secondSessionDay: 4,
  races: [],
  ...extra,
});

const SEASON_LIBRARY: ProposalTemplate[] = [
  ...LIBRARY,
  { ...template('tmp-t8', 'tempo', 8000), code: 'TMPO · 8K@T' },
  { ...template('tmp-t5', 'tempo', 5000), code: 'TMPO · 5K@T' },
  { ...template('int-10k-5', 'intervals', 5000), code: 'INT · 5×1K@10K' },
  { ...template('int-10k-8', 'intervals', 8000), code: 'INT · 8×1K@10K' },
  { ...template('lng-m-22-6', 'long', 6000, 22), code: 'LONG · 22K[6@M]', longFinish: 'M' },
  { ...template('lng-m-22-10', 'long', 10000, 22), code: 'LONG · 22K[10@M]', longFinish: 'M' },
  { ...template('lng-e-22', 'long', 22000, 22), code: 'LNG · 22K@E', longEasy: true },
  { ...template('lng-e-18', 'long', 18000, 18), code: 'LNG · 18K@E', longEasy: true },
];

const proposeSeason = (season: Partial<WeekProposalSeason> = {}, extra: Partial<WeekAutofillAthleteContext> = {}, mode?: 'normal' | 'light' | 'no_quality' | 'break') =>
  computeWeekProposal({
    // The longest recent run is near the plan's long run, as in a plan that is being followed.
    athlete: athlete({ targetKm: 66, season: seasonWeek(season), history: history({ lastLongKm: 20 }), ...extra }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
    templates: SEASON_LIBRARY,
    mode,
  });

test('a season week is built from the plan: its volume, its long run with the marathon part, its sessions on its days', () => {
  const result = proposeSeason();
  const info = result.proposal!;
  assert.equal(info.volumeKm, 66);
  assert.deepEqual(info.season, { weekNumber: 7, totalWeeks: 24, raceName: 'Seville', plannedKm: 66 });
  // The plan decided the volume and the sessions: the alerts that measure the week against the weeks before stay silent.
  assert.deepEqual(result.warnings.filter((item) => ['quality_over_30', 'target_jump'].includes(item.code)), []);
  assert.equal(info.phase, 'בנייה');
  const long = result.suggestions.find((item) => item.kind === 'long')!;
  assert.equal(long.km, 22);
  assert.equal(long.templateId, 'catalog:lng-finish-m?distance=d22000&finish=d6000');
  const quality = result.suggestions.filter((item) => item.kind === 'quality');
  assert.deepEqual(quality.map((item) => [dayIndex(item.date), item.templateId]), [[1, 'tmp-t8'], [4, 'int-10k-5']]);
  assert.ok(quality.every((item) => item.why?.includes('תכנית העונה')));
  assert.equal(result.suggestions.reduce((sum, item) => sum + item.km, 0), 66);
  assert.ok(info.whyLines[0].includes('שבוע 7 מתוך 24'));
  assert.deepEqual(info.review, []);
});

// 2026-11-28: the board showed 60 km next to Michael's name and the week was filled to the plan's 66 (63.2 km on the board).
test('a season week is never filled past the goal shown on the board', () => {
  const total = (result: ReturnType<typeof proposeSeason>) => result.suggestions.reduce((sum, item) => sum + item.km, 0);
  // A standing goal carried from an earlier week (the plan does not drive the goal): it caps the plan's week.
  const capped = proposeSeason({}, { targetKm: 60, targetIsCarried: true });
  assert.equal(capped.proposal!.volumeKm, 60);
  assert.ok(total(capped) <= 60);
  // A carried goal above the plan does not lift the week over the plan.
  assert.equal(proposeSeason({}, { targetKm: 100, targetIsCarried: true }).proposal!.volumeKm, 66);
  // A goal typed for this very week wins, lower or higher.
  assert.equal(proposeSeason({}, { targetKm: 50, targetIsCarried: false }).proposal!.volumeKm, 50);
  assert.equal(proposeSeason({}, { targetKm: 70, targetIsCarried: false }).proposal!.volumeKm, 70);
  // The plan drives the goal: the board shows the plan's number and the week is the plan's.
  assert.equal(proposeSeason({}, { targetKm: 66, targetFromSeason: true }).proposal!.volumeKm, 66);
  assert.equal(seasonWeekKm(66, { targetKm: null, targetIsCarried: false }), 66);
});

test('a season week keeps the plan when the recent load would say otherwise, and a target far from the plan is flagged', () => {
  const heavy = proposeSeason({}, { history: history({ recentWeeksKm: [90, 92, 88], lastLongKm: 30 }) });
  assert.equal(heavy.proposal!.volumeKm, 66);
  assert.equal(heavy.suggestions.find((item) => item.kind === 'long')!.km, 22);
  const apart = proposeSeason({}, { targetKm: 90 });
  assert.equal(apart.proposal!.review.length, 1);
  assert.ok(apart.proposal!.review[0].includes('90'));
});

test('a race in the season week takes the key session, a light mode shortens the week, and no quality drops the sessions', () => {
  const race = proposeSeason({ races: [{ name: 'Park 10K', date: day(2), distanceKm: 10, priority: 'C', replacesKeySession: true }] });
  assert.deepEqual(race.suggestions.filter((item) => item.kind === 'quality').map((item) => item.templateId), ['int-10k-5']);
  assert.equal(proposeSeason({}, {}, 'light').proposal!.volumeKm, 53);
  assert.equal(proposeSeason({}, {}, 'no_quality').suggestions.filter((item) => item.kind === 'quality').length, 0);
});

test('in a season only an A race makes a race week; a B race that takes the long leaves both sessions and no long run', () => {
  const raceOn = (priority: string) => ({
    blockedDates: [{ date: day(6), reason: 'race', title: 'Half', racePriority: priority, distanceKm: 21.1 }],
  }) as Partial<WeekAutofillAthleteContext>;
  const races = (priority: string) => [{ name: 'Half', date: day(6), distanceKm: 21.1, priority, replacesKeySession: false, replacesLong: true }];
  const b = proposeSeason({ races: races('B') }, raceOn('B'));
  assert.equal(b.suggestions.some((item) => item.kind === 'long'), false);
  assert.deepEqual(b.suggestions.filter((item) => item.kind === 'quality').map((item) => item.templateId), ['tmp-t8', 'int-10k-5']);
  assert.ok(b.proposal!.notes.includes('ללא ארוכה השבוע: המירוץ במקומה, לפי תכנית העונה'));
  const a = proposeSeason({ races: races('A') }, raceOn('A'));
  assert.equal(a.suggestions.filter((item) => item.kind === 'quality').length, 0);
  // The B race keeps its week: the session two days before it stays (Thursday), an A race would clear three days.
  // A race on top of the week: the long and both sessions stay.
  const onTop = proposeSeason({ races: [{ ...races('C')[0], date: day(3), replacesLong: false }] });
  assert.ok(onTop.suggestions.some((item) => item.kind === 'long'));
  assert.equal(onTop.suggestions.filter((item) => item.kind === 'quality').length, 2);
});

test('a season session the Library cannot serve leaves a note, a half part picks the HM finish, easy long stays plain', () => {
  const test1 = proposeSeason({ keySession: 'test', keySessionKm: null });
  assert.ok(test1.proposal!.notes.some((line) => line.includes('לבחור ידנית')));
  assert.deepEqual(test1.suggestions.filter((item) => item.kind === 'quality').map((item) => item.templateId), ['int-10k-5']);
  const easy = seasonLongChoice(SEASON_LIBRARY, seasonWeek({ longRun: 'easy' }), 22, 'M');
  assert.equal(easy?.template.templateId, 'lng-e-22');
  const deload = seasonLongChoice(SEASON_LIBRARY, seasonWeek({ longRun: 'easy', deload: true }), 18, 'M');
  assert.equal(deload?.template.templateId, 'lng-e-18');
  const part = seasonLongChoice(SEASON_LIBRARY, seasonWeek({ longFastKm: 10 }), 22, 'M');
  assert.equal(part?.template.templateId, 'catalog:lng-finish-m?distance=d22000&finish=d10000');
});

test('a 15K plan\'s long run is built from its shape, never as an easy long (2026-11-21)', () => {
  const week15 = seasonWeek({ raceDistanceKm: 15, longKm: 16, longRun: 'fast_finish', longRunPace: null, longFastKm: 4, marathonKmInLong: null });
  const long = seasonLongChoice(SEASON_LIBRARY, week15, 16, 'HM');
  assert.equal(long?.template.templateId, 'catalog:lng-finish-hm?distance=d16000&finish=d4000');
  // An old plan's kind reads as the shape it meant.
  const legacy = seasonLongChoice(SEASON_LIBRARY, seasonWeek({ raceDistanceKm: 15, longKm: 16, longRun: 'part_15k', longRunPace: null, longFastKm: 4, marathonKmInLong: null }), 16, 'HM');
  assert.equal(legacy?.template.templateId, long?.template.templateId);
  // Every shape with a fast part finds its Library family.
  for (const [longRun, longRunPace] of [['middle_block', 'M'], ['repeats_inside', 'T'], ['surges', 'every_km'], ['progressive', null]] as const) {
    const shaped = seasonLongChoice(SEASON_LIBRARY, seasonWeek({ longRun, longRunPace, longFastKm: 6 }), 22, 'M');
    assert.match(shaped?.template.templateId ?? '', /^catalog:lng-/, longRun);
  }
});

test('seasonPick keeps to the pace anchor and the nearest main part; the coach\'s week code wins', () => {
  const [key, second] = seasonSessions(seasonWeek({ keySessionKm: 5 }));
  assert.equal(seasonPick(SEASON_LIBRARY, key)?.template.templateId, 'tmp-t5');
  assert.equal(seasonPick(SEASON_LIBRARY, { ...second, km: 9 })?.template.templateId, 'int-10k-8');
  assert.equal(seasonPick(SEASON_LIBRARY, { ...key, code: 'INT · 8×1K@10K' })?.template.templateId, 'int-10k-8');
  // No workout at the anchor: the type's own ladder serves.
  const [hills] = seasonSessions(seasonWeek({ keySession: 'hills', secondSession: 'none' }));
  assert.equal(seasonPick(SEASON_LIBRARY, hills)?.template.templateId, 'hl-a');
  assert.equal(seasonSessions(seasonWeek({ secondSession: 'strides' })).length, 1);
});


// ── A goal with no race: the walk-run ladder week (sketch P1sSCTmG…) ──

const LADDER_POOL: ProposalTemplate[] = [
  ...LIBRARY,
  { ...template('rnw-60-120', 'runwalk', 0, 4), runwalkStep: 0 },
  { ...template('rnw-60-90', 'runwalk', 0, 4), runwalkStep: 1 },
  { ...template('easy-30m', 'easy', 0, 5) },
];

const proposeLadder = (season: Partial<WeekProposalSeason> = {}, extra: { assignments?: AutofillAssignment[]; mode?: 'normal' | 'light' | 'no_quality' | 'break' } = {}) =>
  computeWeekProposal({
    athlete: athlete({ targetKm: null, history: history({ recentWeeksKm: [], lastLongKm: null }), season: seasonWeek({ phase: 'ladder', plannedKm: null, longKm: null, keySession: null, secondSession: null, goalKind: 'continuous_5k', raceName: '', ladderStep: 5, sessions: 3, ...season }) }),
    assignments: extra.assignments ?? [],
    weekStart: WEEK,
    today: WEEK,
    templates: LADDER_POOL,
    mode: extra.mode,
  });

const runMinutes = (steps: WorkoutStep[]): number => steps.reduce((sum, step) => {
  if (step.stepType === 'repeat') return sum + (step.repeatCount ?? 1) * runMinutes(step.children ?? []);
  if (step.stepType !== 'run') return sum;
  return sum + (step.durationUnit === 'minutes' ? Number(step.durationValue) : Number(step.durationValue) / 60);
}, 0);

test('every ladder step has its three sessions with the sketch minutes, and a pyramid never longer than the step', () => {
  const regular = [24, 25, 27, 28, 27, 30, 30, 27, 26, 27, 28, 30];
  const variety = [24, 25, 27, 29, 28, 29, 30, 29, 27, 27, 28, 30];
  const long = [24, 25, 33, 35, 31.5, 35, 36, 33, 32, 33, 35, 37];
  for (let step = 1; step <= 12; step += 1) {
    assert.equal(ladderRegular(step)!.minutes, regular[step - 1], `regular ${step}`);
    assert.equal(ladderVariety(step)!.minutes, variety[step - 1], `variety ${step}`);
    assert.equal(ladderLong(step)!.minutes, long[step - 1], `long ${step}`);
    // Every session opens with 3 minutes of brisk walking, outside the minutes.
    assert.equal(ladderRegular(step)!.custom.steps[0].stepType, 'warmup');
    assert.equal(ladderRegular(step)!.custom.steps[0].plannedNotes, 'walk');
  }
  for (const [step, segments] of Object.entries(LADDER_PYRAMIDS)) {
    const row = ladderRegular(Number(step))!;
    assert.ok(Math.max(...segments) <= runMinutes(row.custom.steps), `pyramid ${step}`);
    assert.ok(runMinutes(ladderVariety(Number(step))!.custom.steps) <= runMinutes(row.custom.steps), `pyramid run ${step}`);
  }
  assert.equal(runMinutes(ladderRegular(12)!.custom.steps), 30);
  assert.equal(ladderVariety(5)!.custom.name, 'פירמידה 1-2-3-2-1-2-3-2');
});

test('a ladder week proposes its sessions only, a rest day between every two, the long one last', () => {
  const result = proposeLadder();
  const picks = result.suggestions;
  assert.equal(picks.length, 3);
  assert.deepEqual(picks.map((item) => dayIndex(item.date)), [1, 3, 6]);
  assert.ok(picks.every((item) => item.workoutType === 'runwalk' && item.custom));
  assert.equal(picks[2].custom!.name, 'אימון ארוך · 31m30s');
  assert.ok(picks.every((item) => item.kind === 'quality'), 'no easy runs or km long run around them');
  const info = result.proposal!;
  assert.deepEqual(info.review, []);
  assert.match(info.reason, /5 ק"מ ברצף · שבוע 7 מתוך 24 · 86m30s/);
  assert.ok(info.whyLines.some((line) => line.includes('שלב 5')));
});

test('two sessions drop the long one, a light week too; four keep a rest day between every two', () => {
  assert.deepEqual(ladderWeekSessions({ ladderStep: 6, sessions: 2 }).map((item) => item.kind), ['regular', 'variety']);
  assert.deepEqual(ladderWeekSessions({ ladderStep: 6, sessions: 3 }, true).map((item) => item.kind), ['regular', 'variety']);
  const four = proposeLadder({ sessions: 4 });
  const dates = four.suggestions.map((item) => item.date);
  // Friday is the athlete's rest day: three sessions fit with a rest day between them, the long one stays out.
  for (let index = 1; index < dates.length; index += 1) assert.ok(dayIndex(dates[index]) - dayIndex(dates[index - 1]) >= 2, dates.join());
  assert.ok(four.proposal!.notes.length > 0 || dates.length === 4);
});

test('the coach\'s own session counts as one, and keeps a rest day from the proposed ones', () => {
  const own: AutofillAssignment = { assignedWorkoutId: 'own', scheduledDate: day(2), status: 'assigned', workoutType: 'runwalk', estimatedDistanceMeters: 3000 };
  const result = proposeLadder({}, { assignments: [own] });
  assert.equal(result.suggestions.length, 2);
  assert.ok(result.suggestions.every((item) => Math.abs(dayIndex(item.date) - 2) >= 2));
});

test('after the ladder the week is easy runs non-stop and the long session, by the plan minutes', () => {
  const result = proposeLadder({ phase: 'consolidation', ladderStep: null, sessionMinutes: 30, longMinutes: 40 });
  assert.deepEqual(result.suggestions.map((item) => item.workoutType), ['easy', 'easy', 'long']);
  // 2026-12-02: an easy or long run is named by its code, never a Hebrew name.
  for (const item of result.suggestions) assert.equal(item.custom!.name, item.custom!.code);
  assert.match(result.suggestions[0].custom!.name, /^EASY/);
  assert.match(result.suggestions[2].custom!.name, /^LONG/);
  assert.equal(proposeLadder({}, { mode: 'break' }).suggestions.length, 0);
});

test('ladder days: the preferred days when free, else the nearest clear one', () => {
  const free = [0, 1, 2, 3, 4, 6].map(day);
  assert.deepEqual(ladderDates({ weekStart: WEEK, free, hardDates: new Set(), count: 3 }).map(dayIndex), [1, 3, 6]);
  assert.deepEqual(ladderDates({ weekStart: WEEK, free: [0, 2, 4, 6].map(day), hardDates: new Set(), count: 3 }).map(dayIndex), [0, 2, 6]);
});

// Found in the live check of 2026-11-28: Michael, 48/0/0 km and a longest run of 11 km, was offered the plan's 26 km.
test('a season long run never jumps far past the longest run of the last 3 weeks, and the week says why', () => {
  assert.equal(seasonLongCapKm(11), 16);
  assert.equal(seasonLongCapKm(30), 39);
  assert.equal(seasonLongCapKm(6), 11);
  assert.equal(seasonLongCapKm(null), null);
  const result = proposeSeason({}, { history: history({ lastLongKm: 11 }) });
  assert.equal(result.suggestions.find((item) => item.kind === 'long')!.km, 16);
  assert.match(result.proposal!.notes.join(' '), /ארוכה 16 ק"מ במקום 22 ק"מ שבתכנית/);
  assert.equal(proposeSeason().proposal!.notes.some((note) => /במקום/.test(note)), false);
});

test('a season week far above the recent weeks carries a note for the coach', () => {
  const result = proposeSeason({}, { history: history({ lastLongKm: 20, recentWeeksKm: [48, 0, 0] }) });
  assert.match(result.proposal!.notes.join(' '), /תכנית העונה נותנת השבוע 66 ק"מ\. השבוע החזק מבין 3 האחרונים היה 48 ק"מ/);
  const near = proposeSeason({}, { history: history({ lastLongKm: 20, recentWeeksKm: [60, 62, 58] }) });
  assert.equal(near.proposal!.notes.some((note) => /השבוע החזק מבין 3 האחרונים היה/.test(note)), false);
});

// Found in the live check of 2026-11-28: Tamara's plan week held one session of 0.5 km; the proposal added a second
// one of no size and picked 12×400.
test('a session the plan gave no km to, in a week the plan sized, is left out', () => {
  const sessions = (extra: Partial<WeekProposalSeason>) => seasonSessions(seasonWeek(extra)).map((item) => item.role);
  assert.deepEqual(sessions({ keySessionKm: 0.5, secondSessionKm: null }), ['key']);
  assert.deepEqual(sessions({ keySessionKm: 8, secondSessionKm: 5 }), ['key', 'second']);
  // A week the plan did not size at all keeps both, as before.
  assert.deepEqual(sessions({ keySessionKm: null, secondSessionKm: null }), ['key', 'second']);
});

test('a race season plan is untouched by the ladder', () => {
  const result = proposeSeason();
  assert.ok(result.suggestions.some((item) => item.kind === 'long' && item.km === 22));
});

test('the coach\'s segments set the long run: their own workout, the HM finish named (2026-11-28)', () => {
  const longRunSegments = [{ kind: 'run' as const, km: 16, pace: 'E', fill: true }, { kind: 'run' as const, km: 6, pace: 'HM' }];
  const long = seasonLongChoice(SEASON_LIBRARY, seasonWeek({ longRun: 'fast_finish', longRunPace: 'HM', longRunSegments }), 22, 'M');
  assert.match(long?.template.templateId ?? '', /^catalog:segments-/);
  assert.equal(long?.template.km, 22);
  assert.equal(long?.template.longFinish, 'HM');
  assert.equal(long?.template.mainVolume, 6000);
  assert.match(long?.why ?? '', /6 ק"מ בקצב HM/);
  // No segments: the old path, untouched.
  const plain = seasonLongChoice(SEASON_LIBRARY, seasonWeek({ longRun: 'fast_finish', longRunPace: 'HM', longFastKm: 6 }), 22, 'M');
  assert.match(plain?.template.templateId ?? '', /^catalog:lng-finish-hm/);
});

// Wave 2, 2026-11-29: a season plan with a 1 km key session gave a 7-minute fartlek in the live check.
test('a season plan with a tiny key session is raised to at least 12 minutes of work', () => {
  const out = computeWeekProposal({
    athlete: athlete({ targetKm: 66, season: seasonWeek({ keySessionKm: 2, secondSession: 'none', secondSessionKm: null }), history: history({ lastLongKm: 20 }) }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
    templates: [...SEASON_LIBRARY, { ...template('tmp-t2', 'tempo', 2000), code: 'TMPO · 2K@T' }],
  });
  const key = out.suggestions.find((item) => item.kind === 'quality');
  assert.ok(key);
  assert.notEqual(key.templateId, 'tmp-t2');
  assert.equal(key.templateId, 'tmp-t5');
  assert.match(key.why ?? '', /12/);
});

// The coach's debrief, 2026-12-11: after weeks of intervals he changed the proposal for variety.
test("variety: a type done in each of the last 3 weeks goes after the others, the coach's own type too", () => {
  const done = (offset: number, executed = true) => ({ date: day(offset), code: 'x', workoutType: 'intervals', sourceTemplateId: null, executed, score: 90 });
  assert.deepEqual(typeOrder(['intervals', 'tempo', 'repetitions'], [done(-17), done(-10), done(-3)], WEEK), ['tempo', 'repetitions', 'intervals']);
  // Given three weeks in a row but one was not run: the coach's own type still leads.
  assert.deepEqual(typeOrder(['intervals', 'tempo', 'repetitions'], [done(-17), done(-10, false), done(-3)], WEEK), ['intervals', 'tempo', 'repetitions']);
  // Two sessions in one week are one week; a session over 3 weeks back does not count.
  assert.equal(weeksDone([done(-25), done(-17), done(-16), done(-3)], 'intervals', WEEK), 2);
});

test('variety: the paces a session works at, easy and effort words left out', () => {
  assert.equal(workPaces('TMPO·3×(3K@10K-5s+3m@E)'), '10K');
  assert.equal(workPaces('FRTK·8×(2m@T+1m@M+1m@T+1m@M)'), 'M,T');
  assert.equal(workPaces('REPS·3K@T+3m›6×(200@R+200)'), 'R,T');
  assert.equal(workPaces('FRTK·4×(2m@fast/1m@medium)'), '');
  assert.equal(workPaces('HILL·6×(30s@fast+1m↓)'), '');
  assert.equal(workPaces(null), '');
});

test('variety: two sessions of one week never run at the very same pace', () => {
  const coded = (id: string, type: string, meters: number, code: string) => ({ ...template(id, type, meters), code });
  // The specific phase of a 10K keeps every type to its 10K workouts: intervals and tempo would both run at 10K pace.
  const pool = [
    coded('i1', 'intervals', 4800, 'INTV·6×(800@10K+2m)'),
    coded('i2', 'intervals', 6400, 'INTV·8×(800@10K+2m)'),
    coded('t1', 'tempo', 3000, 'TMPO·3K@10K'),
    coded('t2', 'tempo', 5000, 'TMPO·5K@10K'),
    coded('r1', 'repetitions', 1600, 'REPS·8×(200@R+200)'),
  ];
  const week = (templates: ProposalTemplate[]) => computeWeekProposal({ athlete: athlete({ history: history({ nextRace: race(3, 10) }) }), assignments: [], weekStart: WEEK, today: WEEK, templates })
    .suggestions.filter((item) => item.kind === 'quality');
  const quality = week(pool);
  assert.deepEqual(quality.map((item) => item.workoutType).sort(), ['intervals', 'repetitions']);
  assert.match(quality.find((item) => item.workoutType === 'repetitions')?.why ?? '', /קצב שונה מהאימון השני בשבוע/);
  // No other pace in the Library: the week keeps its two sessions.
  assert.deepEqual(week(pool.filter((item) => item.templateId !== 'r1')).map((item) => item.workoutType).sort(), ['intervals', 'tempo']);
});

test('variety: held at the cap on the workout of last time, the ladder gives another structure of that size', () => {
  const ladder = [template('i1', 'intervals', 2000), template('i2b', 'intervals', 2900), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500)];
  const done = (id: string, offset: number) => ({ date: day(offset), code: id, workoutType: 'intervals', sourceTemplateId: id, executed: true, score: 98 });
  // 40 km a week: the I cap is 19.2m of work, i2 (15m) is the top. A step up from i2 is held there.
  const pick = (recent: ReturnType<typeof done>[], weekStart?: string) => pickOnLadder({ templates: ladder, workoutType: 'intervals', recent, lighter: false, level: 'advanced', weeklyKm: 40, weekStart })?.templateId;
  assert.equal(pick([done('i2', -5)], WEEK), 'i2b');
  // The other structure was done in the last 3 weeks too: the same workout stays.
  assert.equal(pick([done('i2b', -12), done('i2', -5)], WEEK), 'i2');
  // The only other workout is under 12 minutes of work: never the other structure, the same workout stays.
  assert.equal(pickOnLadder({ templates: ladder.filter((item) => item.templateId !== 'i2b'), workoutType: 'intervals', recent: [done('i2', -5)], lighter: false, level: 'advanced', weeklyKm: 40, weekStart: WEEK })?.templateId, 'i2');
});

test('variety: a season session of a kind with no pace of its own takes another pace than the week\'s other session', () => {
  const coded = (id: string, meters: number, code: string) => ({ ...template(id, 'fartlek', meters), code });
  const pool = [coded('f-t', 4000, 'FRTK·6×(3m@T/2m)'), coded('f-10k', 4300, 'FRTK·6×(3m@10K/2m)')];
  const session = { role: 'second' as const, kind: 'fartlek', label: 'פארטלק', km: 4, day: 3, library: { type: 'fartlek' } };
  assert.equal(seasonPick(pool, session)?.template.templateId, 'f-t');
  const atT = (item: ProposalTemplate) => workPaces(item.code) === 'T';
  assert.equal(seasonPick(pool, session, null, undefined, atT)?.template.templateId, 'f-10k');
  // Every workout of the kind is at that pace: the plan's session stays.
  assert.equal(seasonPick([pool[0]], session, null, undefined, atT)?.template.templateId, 'f-t');
});

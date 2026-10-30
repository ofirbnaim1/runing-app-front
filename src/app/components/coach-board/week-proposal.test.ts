import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays, dayIndex, EMPTY_LOCKS, type AthleteLocks, type AutofillAssignment } from './week-autofill.ts';
import {
  computeWeekProposal,
  editQualityLock,
  isDeloadWeek,
  isProposalReady,
  pickOnLadder,
  proposalLongKm,
  proposalPhase,
  proposalVolume,
  qualityDates,
  sharpenerAnchor,
  athleteLevel,
  isRunwalkAthlete,
  runwalkPick,
  templateLevel,
  typeCapKm,
  painEffect,
  readableHistory,
  toProposalTemplates,
  workoutLevel,
  maintenanceQuality,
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

const propose = (input: { athlete?: Partial<WeekAutofillAthleteContext>; assignments?: AutofillAssignment[]; mode?: 'normal' | 'light' | 'no_quality' | 'break'; locks?: AthleteLocks } = {}) =>
  computeWeekProposal({
    athlete: athlete(input.athlete),
    assignments: input.assignments ?? [],
    weekStart: WEEK,
    today: WEEK,
    templates: LIBRARY,
    mode: input.mode,
    locks: input.locks,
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

test('volume grows 8% from the 3-week average, at most 5 km, and never above the coach target', () => {
  assert.deepEqual(proposalVolume({ history: history(), targetKm: 70, phase: 'maintenance', mode: 'normal' }), { km: 54, deload: false, averageKm: 50 });
  assert.equal(proposalVolume({ history: history({ recentWeeksKm: [80, 82, 78] }), targetKm: 100, phase: 'base', mode: 'normal' }).km, 85);
  assert.equal(proposalVolume({ history: history(), targetKm: 45, phase: 'base', mode: 'normal' }).km, 45);
  assert.equal(proposalVolume({ history: history(), targetKm: 70, phase: 'base', mode: 'light' }).km, 43);
  assert.equal(proposalVolume({ history: history({ recentWeeksKm: [] }), targetKm: 40, phase: 'base', mode: 'normal' }).km, 40);
});

test('three weeks that did not drop make a lighter fourth week', () => {
  assert.equal(isDeloadWeek([54, 52, 50]), true);
  assert.equal(isDeloadWeek([50, 52, 48]), false);
  assert.equal(isDeloadWeek([54, 52, 0]), false);
  assert.equal(proposalVolume({ history: history({ recentWeeksKm: [54, 52, 50] }), targetKm: 70, phase: 'base', mode: 'normal' }).km, 45);
});

test('the long run grows by 1 km, at most 35% of the week, shorter on a lighter week', () => {
  assert.equal(proposalLongKm({ lastLongKm: 16, volumeKm: 60, easySlowPaceSeconds: 335, lighter: false }), 17);
  assert.equal(proposalLongKm({ lastLongKm: 16, volumeKm: 40, easySlowPaceSeconds: 335, lighter: false }), 14);
  assert.equal(proposalLongKm({ lastLongKm: 16, volumeKm: 60, easySlowPaceSeconds: 335, lighter: true }), 13);
  assert.equal(proposalLongKm({ lastLongKm: null, volumeKm: 60, easySlowPaceSeconds: 335, lighter: false }), undefined);
});

test('the ladder steps up after 90%+, stays at 70-89%, steps down when missed; first time = lower third', () => {
  const recent = (score: number | null, executed = true) => [{ date: day(-7), code: 'X', workoutType: 'intervals', sourceTemplateId: 'int-b', executed, score }];
  const pick = (items: WeekProposalHistory['recentQuality'], lighter = false) =>
    pickOnLadder({ templates: LIBRARY, workoutType: 'intervals', recent: items, lighter })?.templateId;
  assert.equal(pick(recent(95)), 'int-c');
  assert.equal(pick(recent(80)), 'int-b');
  assert.equal(pick(recent(50)), 'int-a');
  assert.equal(pick(recent(null, false)), 'int-a');
  assert.equal(pick([]), 'int-a');
  assert.equal(pick(recent(95), true), 'int-b');
  assert.equal(pickOnLadder({ templates: LIBRARY, workoutType: 'tempo', recent: [], lighter: false })?.templateId, 'tmp-a');
});

test('quality days avoid the long run, each other and the 3 days before a race', () => {
  const free = [0, 1, 2, 3, 4, 6].map(day);
  assert.deepEqual(qualityDates({ free, longDate: day(6), hardDates: new Set(), raceDates: [], count: 2 }), [day(2), day(4)].sort());
  // Thursday is next to the Friday long run: Tuesday and Sunday instead.
  assert.deepEqual(qualityDates({ free, longDate: day(5), hardDates: new Set(), raceDates: [], count: 2 }), [day(0), day(2)]);
  assert.deepEqual(qualityDates({ free, longDate: day(6), hardDates: new Set([day(3)]), raceDates: [], count: 2 }), [day(1)]);
  assert.deepEqual(qualityDates({ free, longDate: null, hardDates: new Set(), raceDates: [day(4)], count: 1 }), [day(0)]);
});

test('the week after a race: one quality from the Library, the long run from the last one, easy runs for the rest', () => {
  const result = propose({ athlete: { history: history({ lastRaceDate: day(-3) }) } });
  const quality = result.suggestions.filter((item) => item.kind === 'quality');
  assert.equal(quality.length, 1);
  assert.equal(dayIndex(quality[0].date), 2);
  assert.ok(quality[0].templateId);
  assert.deepEqual(quality[0].target, { mode: 'none' });
  const long = result.suggestions.find((item) => item.kind === 'long');
  assert.equal(long?.km, 17);
  assert.equal(dayIndex(long!.date), 6);
  assert.equal(result.suggestions.reduce((sum, item) => sum + item.km, 0), 54);
  assert.equal(result.targetKm, 70);
  assert.equal(result.proposal?.volumeKm, 54);
  assert.equal(result.proposal?.phase, 'תחזוקה');
  assert.ok(result.suggestions.every((item) => item.kind === 'quality' || item.target.mode === 'none'));
  assert.equal(isProposalReady(result), true);
  assert.ok(result.proposal?.whyLines.includes('שבוע אחרי מירוץ: אימון איכות אחד'));
});

test('no race ahead: two quality sessions, one the week after a race or in a lighter week', () => {
  const qualityOf = (result: ReturnType<typeof propose>) => result.suggestions.filter((item) => item.kind === 'quality').length;
  assert.equal(qualityOf(propose()), 2);
  assert.equal(qualityOf(propose({ athlete: { history: history({ lastRaceDate: day(-10) }) } })), 2);
  assert.equal(qualityOf(propose({ mode: 'light' })), 1);
  assert.equal(qualityOf(propose({ athlete: { history: history({ recentWeeksKm: [20, 22, 18] }) } })), 1);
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
  assert.ok(light.suggestions.reduce((sum, item) => sum + item.km, 0) < 54);
});

test('reported pain or no runs puts the athlete under review: not in approve-all-ready', () => {
  const pain = propose({ athlete: { history: history({ painDates: [day(-2)] }) } });
  assert.equal(pain.proposal?.review.length, 1);
  assert.equal(isProposalReady(pain), false);
  const empty = propose({ athlete: { history: history({ recentWeeksKm: [0, 0, 0], lastLongKm: null }) } });
  assert.ok((empty.proposal?.review.length ?? 0) > 0);
  assert.equal(empty.proposal?.volumeKm, 70);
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

test('levels come from the numbers: the workout from Daniels volume, the athlete from recent km', () => {
  assert.equal(templateLevel(template('i1', 'intervals', 3000)), 'beginner');
  assert.equal(templateLevel(template('i2', 'intervals', 5000)), 'intermediate');
  assert.equal(templateLevel(template('i3', 'intervals', 8000)), 'advanced');
  assert.equal(templateLevel(template('t1', 'threshold', 8000)), 'intermediate');
  assert.deepEqual([athleteLevel(null), athleteLevel(20), athleteLevel(30), athleteLevel(60)], ['beginner', 'beginner', 'intermediate', 'advanced']);
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 5000), template('i4', 'intervals', 8000), template('i5', 'intervals', 9500)];
  // First time: the athlete's level starts at its first step.
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: [], lighter: false, level: 'beginner' })?.templateId, 'i1');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: [], lighter: false, level: 'intermediate' })?.templateId, 'i3');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: [], lighter: false, level: 'advanced' })?.templateId, 'i4');
  // A beginner climbs into intermediate, not straight to advanced.
  const done = (id: string) => [{ date: day(-5), code: id, workoutType: 'intervals', sourceTemplateId: id, executed: true, score: 95 }];
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i2'), lighter: false, level: 'beginner' })?.templateId, 'i3');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i3'), lighter: false, level: 'beginner' })?.templateId, 'i3');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i3'), lighter: false, level: 'intermediate' })?.templateId, 'i4');
});

test('run/walk athletes: one run/walk session a week, one step up the ladder when the last was run', () => {
  const ladder = [0, 1, 2].map((step) => ({ ...template(`rw-${step}`, 'runwalk', 3000, 4), runwalkStep: step }));
  const recent = (id: string, executed: boolean, score: number | null = 90) => [{ date: day(-5), code: id.toUpperCase(), workoutType: 'runwalk', sourceTemplateId: id, executed, score }];
  assert.equal(isRunwalkAthlete(history()), false);
  assert.equal(isRunwalkAthlete(history({ recentQuality: recent('rw-0', true) })), true);
  assert.equal(runwalkPick({ templates: ladder, recent: [], lighter: false })?.template.templateId, 'rw-0');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-0', true), lighter: false })?.template.templateId, 'rw-1');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-1', false), lighter: false })?.template.templateId, 'rw-1');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-1', true, 50), lighter: false })?.template.templateId, 'rw-1');
  assert.equal(runwalkPick({ templates: ladder, recent: recent('rw-2', true), lighter: false })?.template.templateId, 'rw-2');
  // In the week: the run/walk step instead of quality, and no easy or long runs around it.
  const result = computeWeekProposal({
    athlete: athlete({ history: history({ recentWeeksKm: [12, 14, 13], lastLongKm: 5, recentQuality: recent('rw-0', true) }) }),
    assignments: [],
    weekStart: WEEK,
    today: WEEK,
    templates: [...LIBRARY, ...ladder],
  });
  assert.deepEqual(result.suggestions.map((item) => [item.kind, item.templateId]), [['quality', 'rw-1']]);
  assert.equal(result.suggestedKm, result.suggestions[0].km);
  assert.equal(result.proposal?.volumeKm, result.suggestions[0].km);
});

test('the code is the one the Library shows: an old generated code gets its paces back', () => {
  const steps = [{ stepKey: 's1', stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 25, durationUnit: 'minutes', plannedNotes: 'vdot_threshold', repeatCount: null, children: [] }];
  const [template] = toProposalTemplates([{ templateId: 't', name: 'Tempo', code: 'TMPO·25m', workoutType: 'tempo', steps }], {});
  assert.equal(template.code, 'TMPO·25m@T·~5.8KM');
});

test('the Library tags a quality workout with the level the proposal gives it, and nothing on an easy run', () => {
  const steps = [{ stepKey: 's1', stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 25, durationUnit: 'minutes', plannedNotes: 'vdot_threshold', repeatCount: null, children: [] }];
  const [template] = toProposalTemplates([{ templateId: 't', name: 'Tempo', workoutType: 'tempo', steps }], {});
  assert.equal(workoutLevel('tempo', steps, {}), templateLevel(template));
  assert.equal(workoutLevel('easy', steps, {}), null);
});

test('caps follow Daniels: the smaller of the fixed cap and a share of the weekly km', () => {
  assert.equal(typeCapKm('intervals', 87), 6.96);
  assert.equal(typeCapKm('intervals', 150), 10);
  assert.equal(typeCapKm('repetitions', 40), 2);
  assert.equal(typeCapKm('threshold', 87), 8.7);
  assert.equal(typeCapKm('intervals', null), 10);
  // 87 km a week: 5.3 km of I work is three quarters of the cap.
  assert.equal(templateLevel(template('i', 'intervals', 5300), 87), 'advanced');
  assert.equal(templateLevel(template('i', 'intervals', 5300)), 'intermediate');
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

test('a step up never goes above the cap for the type', () => {
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500)];
  const done = (id: string) => [{ date: day(-5), code: id, workoutType: 'intervals', sourceTemplateId: id, executed: true, score: 98 }];
  // 50 km a week: the I cap is 4 km, so i3 (4.5 km) is out of reach.
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i2'), lighter: false, level: 'advanced', weeklyKm: 50 })?.templateId, 'i2');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: done('i2'), lighter: false, level: 'advanced', weeklyKm: 80 })?.templateId, 'i3');
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: [], lighter: false, level: 'advanced', weeklyKm: 50 })?.templateId, 'i2');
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
  const ladder = [template('i1', 'intervals', 2000), template('i2', 'intervals', 3000), template('i3', 'intervals', 4500)];
  assert.equal(pickOnLadder({ templates: ladder, workoutType: 'intervals', recent: read.recentQuality, lighter: false, weeklyKm: 80 })?.templateId, 'i3');
});

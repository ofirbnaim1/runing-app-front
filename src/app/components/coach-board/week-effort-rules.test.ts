// The coach's rules of 2026-11-14, second round: the athlete's effort rating counts, a reduction week cuts volume
// only, the week target equals what was approved, and a chosen session never sits on a blocked day.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { addDays, approvedWeekKm, type AthleteLocks } from './week-autofill.ts';
import { seasonPick, type SeasonLast, type SeasonSession } from './season-proposal.ts';
import { computeWeekProposal, firstWeekAutofill, hardRatedRuns, pickOnLadder, tiredTwoWeeks, proposalLongKm, type ProposalTemplate } from './week-proposal.ts';

setLang('he');

const WEEK = '2026-11-15'; // a Sunday
const day = (index: number) => addDays(WEEK, index);

const history = (extra: Partial<WeekProposalHistory> = {}): WeekProposalHistory => ({
  recentWeeksKm: [60, 62, 58], lastLongKm: 18, recentQuality: [], painDates: [], nextRace: null, ...extra,
});
const athlete = (extra: Partial<WeekAutofillAthleteContext> = {}): WeekAutofillAthleteContext => ({
  athleteId: 'a1', targetKm: 70, targetIsCarried: false, previousWeekTargetKm: 65, previousWeekCompletedKm: 60, completedKm: 0,
  unplannedRuns: [], restDays: [], restDaysThisWeek: null, longRunDay: 6,
  easyTarget: { mode: 'none', easySlowPaceSeconds: 320, vdot: 50, hrLow: 140, hrHigh: 150, maxHr: 190 },
  blockedDates: [], history: history(), ...extra,
});
const template = (templateId: string, workoutType: string, mainVolume: number, km = 12): ProposalTemplate => ({ templateId, name: templateId, code: templateId.toUpperCase(), workoutType, km, mainVolume });
const LIBRARY: ProposalTemplate[] = [
  template('int-a', 'intervals', 3000), template('int-b', 'intervals', 5000), template('int-c', 'intervals', 7000),
  template('tmp-a', 'tempo', 4000), template('tmp-b', 'threshold', 6000), template('fk-a', 'fartlek', 3000),
];
const propose = (extra: Partial<WeekAutofillAthleteContext> = {}, locks?: AthleteLocks) =>
  computeWeekProposal({ athlete: athlete(extra), assignments: [], weekStart: WEEK, today: WEEK, templates: LIBRARY, locks });

test('a session rated as a max effort holds its step: no step up, and no step down for the rating', () => {
  // Run twice in a row: a step up of over 30% more work needs it (rise-cap.test.ts).
  const run = (score: number) => [-13, -6].map((at) => ({ date: day(at), code: 'INT-B', workoutType: 'intervals', sourceTemplateId: 'int-b', executed: true, score }));
  const last = run(80);
  const pick = (rpe: number | null, recent = last) => pickOnLadder({
    templates: LIBRARY, workoutType: 'intervals', recent, lighter: false,
    feedback: rpe == null ? [] : [{ date: day(-6), rpe, pain: false, painRegions: [] }],
  })?.templateId;
  // 80% is "the same step": the rating never lowers it.
  assert.equal(pick(null), 'int-b');
  assert.equal(pick(9), 'int-b');
  assert.equal(pick(10), 'int-b');
  // 97% is "a step up": a hard but not maximal rating lets it, a max effort holds it.
  assert.equal(pick(null, run(97)), 'int-c');
  assert.equal(pick(8, run(97)), 'int-c');
  assert.equal(pick(9, run(97)), 'int-b');
  assert.equal(pick(10, run(97)), 'int-b');
  // A rating of another day does not count.
  assert.equal(pickOnLadder({ templates: LIBRARY, workoutType: 'intervals', recent: last, lighter: false, feedback: [{ date: day(-5), rpe: 10, pain: false, painRegions: [] }] })?.templateId, 'int-b');
});

test('hard-rated runs outside the quality days are counted for the week note', () => {
  const data = history({
    recentQuality: [{ date: day(-6), code: 'INT-B', workoutType: 'intervals', sourceTemplateId: 'int-b', executed: true, score: 95 }],
    recentFeedback: [
      { date: day(-6), rpe: 9, pain: false, painRegions: [] }, // a quality day: expected to be hard
      { date: day(-4), rpe: 8, pain: false, painRegions: [] },
      { date: day(-2), rpe: 9, pain: false, painRegions: [] },
      { date: day(-1), rpe: 5, pain: false, painRegions: [] },
      { date: day(-9), rpe: 10, pain: false, painRegions: [] }, // older than a week
    ],
  });
  assert.equal(hardRatedRuns(data, WEEK), 2);
  const result = propose({ history: data });
  assert.ok(result.proposal!.notes.some((note) => note.includes('2 ריצות מחוץ לימי האיכות דורגו 8 מתוך 10 ומעלה')));
});

test('a reduction week cuts the volume and nothing else: the long run and both sessions keep their size', () => {
  const reduction = propose({ history: history({ recentWeeksKm: [64, 62, 60] }) });
  assert.ok(reduction.proposal!.volumeKm < 62);
  assert.equal(reduction.suggestions.filter((item) => item.kind === 'quality').length, 2);
  const long = reduction.suggestions.find((item) => item.kind === 'long');
  assert.equal(long?.km, proposalLongKm({ lastLongKm: 18, volumeKm: reduction.proposal!.volumeKm, easySlowPaceSeconds: 320, lighter: false }));
  assert.equal(reduction.suggestions.some((item) => (item.why ?? '').includes('שלב אחד למטה')), false);
});

test('the week target after approval is what the week holds', () => {
  assert.equal(approvedWeekKm({ plannedQualityKm: 12.7, plannedAutofillKm: 12.8, unplannedKm: 0, raceKm: 0, suggestedKm: 34 }), 60);
  const source = fs.readFileSync(new URL('./useWeekAutofill.ts', import.meta.url), 'utf8');
  // Approval saves the approved total as this week's target only, and Undo puts the old target back.
  assert.match(source, /targetKm: item\.targetKm, targetThisWeekOnly: true/);
  assert.match(source, /targetKm: item\.before, targetThisWeekOnly: true/);
});

test('a session the coach chose is left out when its day became not available', () => {
  const locks: AthleteLocks = { runs: [], skipDates: [], quality: [{ date: day(1), templateId: 'int-b', locked: true }, { date: day(3), templateId: 'tmp-a', locked: true }] };
  const result = propose({ blockedDates: [{ date: day(1), reason: 'unavailable' }] as WeekAutofillAthleteContext['blockedDates'] }, locks);
  const quality = result.suggestions.filter((item) => item.kind === 'quality');
  assert.deepEqual(quality.map((item) => item.date), [day(3)]);
  assert.ok(result.proposal!.notes.some((note) => note.includes('INT-B') && note.includes('לא זמין')));
});

test('hard-rated easy runs two weeks in a row lower the first quality session; one week is a note only', () => {
  const rated = (...days: number[]) => days.map((offset) => ({ date: day(offset), rpe: 8 }));
  const last = [
    { date: day(-6), code: 'INT-B', workoutType: 'intervals', sourceTemplateId: 'int-b', executed: true, score: 80 },
    { date: day(-4), code: 'TMP-B', workoutType: 'tempo', sourceTemplateId: 'tmp-b', executed: true, score: 80 },
  ];
  const oneWeek = history({ recentQuality: last, recentEffort: rated(-2, -3) });
  const twoWeeks = history({ recentQuality: last, recentEffort: rated(-2, -3, -9, -11) });
  assert.equal(tiredTwoWeeks(oneWeek, WEEK), false);
  assert.equal(tiredTwoWeeks(twoWeeks, WEEK), true);
  // A hard rating on a quality day is expected, and an older server (no two weeks of ratings) never triggers it.
  assert.equal(tiredTwoWeeks(history({ recentQuality: last, recentEffort: rated(-6, -3, -9, -11) }), WEEK), false);
  assert.equal(tiredTwoWeeks(history({ recentQuality: last, recentFeedback: rated(-2, -3, -9, -11).map((item) => ({ ...item, pain: false, painRegions: [] })) }), WEEK), false);

  const twoLadders = LIBRARY.filter((item) => item.workoutType !== 'fartlek');
  const quality = (data: WeekProposalHistory) => computeWeekProposal({ athlete: athlete({ history: data }), assignments: [], weekStart: WEEK, today: WEEK, templates: twoLadders })
    .suggestions.filter((item) => item.kind === 'quality');
  // 80% keeps both sessions on their step; two tired weeks take the first session one step down, and say why.
  const calm = quality(oneWeek);
  const tired = quality(twoWeeks);
  assert.deepEqual(calm.map((item) => item.templateId).sort(), ['int-b', 'tmp-b']);
  assert.equal(tired.length, 2);
  assert.equal(tired[0].templateId, calm[0].templateId === 'int-b' ? 'int-a' : 'tmp-a');
  assert.equal(tired[1].templateId, calm[1].templateId);
  assert.match(tired[0].why ?? '', /שבועיים ברצף/);
  assert.doesNotMatch(tired[1].why ?? '', /שבועיים ברצף/);
  assert.ok(propose({ history: twoWeeks }).proposal!.notes.some((note) => note.includes('שבועיים ברצף')));
  assert.ok(propose({ history: oneWeek }).proposal!.notes.some((note) => note.includes('2 ריצות מחוץ לימי האיכות')));
});

// Stage 2 of the season model: the plan sets the kind and its size, the athlete's last run of the type sets the step.
const T_LADDER: ProposalTemplate[] = [5, 6, 7, 8, 10].map((km) => ({ ...template(`t-${km}`, 'tempo', km * 1000), code: `TMPO·${km}K@T` }));
const tempoSession = (km: number): SeasonSession => ({ role: 'key', kind: 'tempo_t', label: 'טמפו T', km, day: 1, library: { type: 'tempo', pace: 'T' } });

test('a season session takes its step from the last run of the type, near the plan size', () => {
  const pick = (last: SeasonLast | null) => seasonPick(T_LADDER, tempoSession(7), last);
  // No run of this type yet: the workout nearest the plan's km, as before.
  assert.equal(pick(null)?.template.templateId, 't-7');
  // A step up from the last one, the same step, and a rating that held it.
  assert.equal(pick({ templateId: 't-7', step: 1, why: 'up' })?.template.templateId, 't-8');
  assert.equal(pick({ templateId: 't-7', step: 0, why: 'held' })?.template.templateId, 't-7');
  assert.equal(pick({ templateId: 't-6', step: 0, why: 'same' })?.template.templateId, 't-6');
  // The plan still sets the size: a step that lands more than 20% from the plan's km is held at the edge, and says so.
  const low = pick({ templateId: 't-5', step: -1, why: 'down' });
  assert.equal(low?.template.templateId, 't-6');
  assert.match(low!.why, /20%/);
  assert.equal(pick({ templateId: 't-10', step: 1, why: 'up' })?.template.templateId, 't-8');
  // A workout of another type says nothing about this one.
  assert.equal(seasonPick([...T_LADDER, ...LIBRARY], tempoSession(7), { templateId: 'int-b', step: 1, why: 'up' })?.template.templateId, 't-7');
});

test('a season week reads the athlete: a max effort holds the tempo, a good run steps it up', () => {
  const season = {
    weekNumber: 7, totalWeeks: 16, phase: 'build', deload: false, recovering: false, postRace: false, raceName: 'Tiberias', raceDate: '2027-02-27', raceDistanceKm: 42.2,
    plannedKm: 70, longKm: 18, longRun: 'easy', marathonKmInLong: null, halfMarathonKmInLong: null,
    keySession: 'tempo_t', keySessionKm: 7, keySessionDay: 1, secondSession: 'none', secondSessionKm: null, secondSessionDay: 3, races: [],
  } as unknown as WeekAutofillAthleteContext['season'];
  const week = (rpe: number | null) => computeWeekProposal({
    athlete: athlete({
      season,
      history: history({
        recentQuality: [{ date: day(-6), code: 'TMPO·7K@T', workoutType: 'tempo', sourceTemplateId: 't-7', executed: true, score: 96 }],
        recentFeedback: rpe == null ? [] : [{ date: day(-6), rpe, pain: false, painRegions: [] }],
      }),
    }),
    assignments: [], weekStart: WEEK, today: WEEK, templates: T_LADDER,
  }).suggestions.find((item) => item.kind === 'quality');
  assert.equal(week(null)?.templateId, 't-8');
  assert.match(week(null)?.why ?? '', /96%/);
  assert.equal(week(9)?.templateId, 't-7');
  assert.match(week(9)?.why ?? '', /9 מתוך 10/);
});

test('a week of a training block with no race never speaks of a race', () => {
  const season = {
    weekNumber: 4, totalWeeks: 12, phase: 'build', deload: true, recovering: false, postRace: false, raceName: '', raceDate: '2027-02-07', raceDistanceKm: 10, noRace: true,
    plannedKm: 48, longKm: 16, longRun: 'easy', marathonKmInLong: null, halfMarathonKmInLong: null,
    keySession: 'tempo_t', keySessionKm: 6, keySessionDay: 1, secondSession: 'none', secondSessionKm: null, secondSessionDay: 3, races: [],
  } as unknown as WeekAutofillAthleteContext['season'];
  const result = computeWeekProposal({ athlete: athlete({ season }), assignments: [], weekStart: WEEK, today: WEEK, templates: T_LADDER });
  const text = [result.proposal!.reason, ...(result.proposal!.whyLines ?? [])].join(' | ');
  assert.match(text, /בלוק האימונים, בלי מירוץ/);
  assert.match(text, /בלוק אימונים בלי מירוץ · שבוע 4 מתוך 12/);
  assert.doesNotMatch(text, /למרוץ|ל מרוץ|לקראת/);
  // A reduction week of the block: the plan's long run, as it is.
  assert.equal(result.suggestions.find((item) => item.kind === 'long')?.km, 16);
});

test('the first week of an athlete with no runs holds no long run on five free days', () => {
  const noRuns = athlete({ history: undefined, targetKm: 40, blockedDates: [{ date: day(0), reason: 'unavailable' }, { date: day(1), reason: 'unavailable' }] as WeekAutofillAthleteContext['blockedDates'] });
  const result = firstWeekAutofill({ athlete: noRuns, assignments: [], weekStart: WEEK, today: WEEK });
  assert.equal(result.suggestions.some((item) => item.kind === 'long'), false);
  assert.ok(result.suggestions.length > 0);
});

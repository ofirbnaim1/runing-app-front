import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext, WeekProposalHistory } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { checkProposal, withProposalCheck, PROPOSAL_CHECK, type ProposalCheckRule } from './proposal-check.ts';
import { addDays, type AutofillAssignment, type AutofillResult, type AutofillSuggestion } from './week-autofill.ts';
import { proposalPool } from './week-proposal-catalog.ts';
import { computeWeekProposal, firstWeekAutofill, workSeconds } from './week-proposal.ts';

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
  targetKm: 50,
  targetIsCarried: false,
  previousWeekTargetKm: 50,
  previousWeekCompletedKm: 48,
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

let next = 0;
const run = (date: string, kind: AutofillSuggestion['kind'], km: number, extra: Partial<AutofillSuggestion> = {}): AutofillSuggestion => ({
  id: `s${(next += 1)}`,
  date,
  km,
  kind,
  slot: kind === 'quality' ? 'quality' : kind === 'long' ? 'long' : 'easy',
  target: { kind: 'none' },
  locked: false,
  ...extra,
} as AutofillSuggestion);

const result = (suggestions: AutofillSuggestion[]): AutofillResult => ({
  athleteId: 'a1',
  status: 'ok',
  targetKm: 50,
  plannedQualityKm: 0,
  qualityCount: 0,
  qualityDoneCount: 0,
  plannedAutofillKm: 0,
  unplannedKm: 0,
  suggestedKm: suggestions.reduce((sum, item) => sum + item.km, 0),
  gapKm: 0,
  suggestions,
  warnings: [],
  unbalanced: false,
  removableIds: [],
  proposal: { phase: 'בסיס', review: [] },
} as unknown as AutofillResult);

const rules = (findings: { rule: ProposalCheckRule }[]) => findings.map((item) => item.rule);
const check = (suggestions: AutofillSuggestion[], extra: { athlete?: Partial<WeekAutofillAthleteContext>; assignments?: AutofillAssignment[]; workOf?: (id: string) => number | null; specificPhase?: boolean } = {}) =>
  checkProposal({ athlete: athlete(extra.athlete), assignments: extra.assignments ?? [], weekStart: WEEK, workOf: extra.workOf, specificPhase: extra.specificPhase }, result(suggestions));

const QUALITY = (date: string, extra: Partial<AutofillSuggestion> = {}) => run(date, 'quality', 10, { code: 'INT · 5×1K@I', workoutType: 'intervals', templateId: 'int', ...extra });

test('a clean week has no finding', () => {
  const week = [QUALITY(day(1)), run(day(2), 'easy', 8), QUALITY(day(3), { code: 'TMP · 20m@T', workoutType: 'tempo' }), run(day(4), 'easy', 8), run(day(6), 'long', 18, { code: 'LONG · 18K@E' })];
  assert.deepEqual(check(week, { workOf: () => 1200 }), []);
});

test('two hard days in a row the proposal made are flagged; two the coach placed are his choice', () => {
  assert.deepEqual(rules(check([QUALITY(day(1)), QUALITY(day(2))])), ['back_to_back']);
  const own: AutofillAssignment[] = [
    { assignedWorkoutId: 'x1', scheduledDate: day(1), workoutType: 'intervals', code: 'INT' },
    { assignedWorkoutId: 'x2', scheduledDate: day(2), workoutType: 'tempo', code: 'TMP' },
  ];
  assert.deepEqual(check([run(day(4), 'easy', 8)], { assignments: own }), []);
  // One of the coach's next to a proposed one counts.
  assert.deepEqual(rules(check([QUALITY(day(3))], { assignments: own })), ['back_to_back']);
});

test('more than three hard sessions with the long run are flagged', () => {
  const week = [QUALITY(day(0)), QUALITY(day(2)), QUALITY(day(4)), run(day(6), 'long', 18, { code: 'LONG · 18K@E' })];
  assert.deepEqual(rules(check(week)), ['too_many_hard']);
  assert.equal(PROPOSAL_CHECK.hardPerWeek, 3);
});

test('an easy run over 60% of the long run is flagged', () => {
  const week = [run(day(1), 'easy', 12), run(day(6), 'long', 16, { code: 'LONG · 16K@E' })];
  assert.deepEqual(rules(check(week)), ['easy_over_long']);
  assert.deepEqual(check([run(day(1), 'easy', 10), run(day(6), 'long', 16, { code: 'LONG · 16K@E' })]), []);
});

test('a quality session under 12 minutes of work is flagged, short types are not', () => {
  assert.deepEqual(rules(check([QUALITY(day(1))], { workOf: () => 7 * 60 })), ['under_floor']);
  assert.deepEqual(check([QUALITY(day(1), { workoutType: 'repetitions', code: 'REP · 8×200m@R' })], { workOf: () => 5 * 60 }), []);
  assert.deepEqual(check([QUALITY(day(1), { workoutType: 'hills', code: 'HIL · 8×30s' })], { workOf: () => 4 * 60 }), []);
});

test('a hill climb over 90 seconds is flagged', () => {
  assert.deepEqual(rules(check([QUALITY(day(1), { workoutType: 'hills', code: 'HIL · 5×2m@fast' })])), ['long_hill']);
  assert.deepEqual(check([QUALITY(day(1), { workoutType: 'hills', code: 'HIL · 10×45s@fast' })]), []);
});

test('a strong long run after a strong one within 13 days is flagged, not in the specific phase', () => {
  const last = history({ recentQuality: [{ date: day(-7), code: 'LONG · 18K, 5K@M', workoutType: 'long', executed: true }] });
  const strong = [run(day(6), 'long', 18, { code: 'LONG · 18K, 5K@M' })];
  assert.deepEqual(rules(check(strong, { athlete: { history: last } })), ['strong_long_twice']);
  assert.deepEqual(check(strong, { athlete: { history: last }, specificPhase: true }), []);
  assert.deepEqual(check([run(day(6), 'long', 18, { code: 'LONG · 18K@E' })], { athlete: { history: last } }), []);
  const old = history({ recentQuality: [{ date: day(-20), code: 'LONG · 18K, 5K@M', workoutType: 'long', executed: true }] });
  assert.deepEqual(check(strong, { athlete: { history: old } }), []);
});

test('a run on a rest day or a day away is flagged', () => {
  assert.deepEqual(rules(check([run(day(5), 'easy', 8)])), ['on_a_day_off']);
  assert.deepEqual(rules(check([run(day(2), 'easy', 8)], { athlete: { blockedDates: [{ date: day(2) } as never] } })), ['on_a_day_off']);
  assert.deepEqual(check([run(day(5), 'easy', 8)], { athlete: { restDaysThisWeek: [3] } }), []);
});

test('the findings join "worth a look before approving"', () => {
  const out = withProposalCheck({ athlete: athlete(), assignments: [], weekStart: WEEK }, result([run(day(5), 'easy', 8)]));
  assert.equal(out.proposal?.review.length, 1);
  assert.match(out.proposal?.review[0] ?? '', /יום מנוחה/);
});

// The gate: the engine's own weeks, over many athletes, raise nothing.
test('the engine proposes clean weeks across volumes, phases and first weeks', () => {
  const pool = proposalPool([], { anchors: null, thresholdPaceSeconds: 240 });
  const byId = new Map(pool.map((item) => [item.templateId, item]));
  const workOf = (id: string) => { const item = byId.get(id); return item ? workSeconds(item) : null; };
  const bad: string[] = [];
  for (const km of [15, 25, 35, 50, 65, 80, 100]) {
    for (const weeksOut of [null, 2, 6, 12, 20]) {
      for (const distanceKm of [10, 21.1, 42.2]) {
        if (weeksOut == null && distanceKm !== 10) continue;
        const nextRace = weeksOut == null ? null : { date: day(weeksOut * 7 + 6), title: 'מרוץ', distanceKm, priority: 'A', weeksOut };
        const who = athlete({ targetKm: km, previousWeekTargetKm: km, previousWeekCompletedKm: km, history: history({ recentWeeksKm: [km, km, km], lastLongKm: Math.round(km * 0.3), nextRace } as Partial<WeekProposalHistory>) });
        const input = { athlete: who, assignments: [], weekStart: WEEK, today: WEEK, templates: pool };
        const out = computeWeekProposal(input as never);
        const found = checkProposal({ athlete: who, assignments: [], weekStart: WEEK, workOf }, out);
        if (found.length) bad.push(`${km}km race ${weeksOut ?? '-'}w ${distanceKm}: ${rules(found).join(',')}`);
      }
    }
    const first = athlete({ targetKm: km, history: null as never });
    const out = firstWeekAutofill({ athlete: first, assignments: [], weekStart: WEEK, today: WEEK, templates: pool } as never);
    const found = checkProposal({ athlete: first, assignments: [], weekStart: WEEK, workOf }, out);
    if (found.length) bad.push(`first week ${km}km: ${rules(found).join(',')}`);
  }
  assert.deepEqual(bad, []);
});

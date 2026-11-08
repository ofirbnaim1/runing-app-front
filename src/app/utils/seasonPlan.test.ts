import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeasonPlan, SeasonWeek, SeasonWeekProgress } from '../api/planning-contracts';
import { applyWeekEdit, arcBars, blocksForDistance, deviationText, longRunLabel, missingForNumbers, parseKm, RACE_SLOTS, raceSlot, raceSlotFlags, seasonPosition, sessionDone, sessionLabel, SESSION_KINDS, sessionWithAlternates, shiftWeek, shownKm, toggleAlternate, toSaveRequest, warningText, weekSessions, weekTags } from './seasonPlan.ts';

const week = (number: number, weekStart: string, extra: Partial<SeasonWeek> = {}): SeasonWeek => ({
  number,
  weekStart,
  phase: 'build',
  deload: false,
  deloadByCoach: false,
  postRace: false,
  sources: {},
  races: [],
  ...extra,
});

const plan = (weeks: SeasonWeek[]): SeasonPlan => ({
  clubId: 'c',
  athleteId: 'a',
  status: 'draft',
  raceGoalId: 'g',
  raceName: 'Seville',
  raceDate: '2027-02-21',
  raceDistanceKm: 42.2,
  startWeek: weeks[0]?.weekStart ?? '2026-11-01',
  deloadEvery: 4,
  blocks: [{ phase: 'build', weeks: weeks.length, keySession: 'tempo_t', secondSession: 'intervals', secondSessionAlternates: ['progression'], longRun: 'progressive_finish' }],
  weeks,
  updatedAt: '',
  updatedByEmail: '',
});

test('a race takes the key slot and leaves no second session', () => {
  const race = { goalId: 'r', name: 'Half', date: '2026-11-13', priority: 'B', replacesKeySession: true };
  const raced = plan([week(1, '2026-11-08', { races: [race] })]);
  assert.deepEqual(weekSessions(raced, raced.weeks[0]).key, 'Half');
  assert.equal(weekSessions(raced, raced.weeks[0]).second, '');

  const kept = plan([week(1, '2026-11-08', { races: [{ ...race, replacesKeySession: false }] })]);
  assert.equal(weekSessions(kept, kept.weeks[0]).key, 'Tempo T');
});

test('"המירוץ במקום": key, long, both or other, each with its two flags, and the long reads as the race', () => {
  for (const slot of RACE_SLOTS) assert.equal(raceSlot(raceSlotFlags(slot)), slot);
  assert.deepEqual(raceSlotFlags('other'), { replacesKeySession: false, replacesLong: false });
  assert.equal(raceSlot({ replacesKeySession: true }), 'key');
  assert.equal(RACE_SLOTS[RACE_SLOTS.length - 1], 'other');
  const race = { goalId: 'r', name: 'Half', date: '2026-11-14', priority: 'B', replacesKeySession: false, replacesLong: true };
  const raced = plan([week(1, '2026-11-08', { races: [race] })]);
  assert.equal(weekSessions(raced, raced.weeks[0]).longRun, 'Half');
  assert.equal(weekSessions(raced, raced.weeks[0]).key, 'Tempo T');
});

test('a season week reads for the proposal as the server maps it: the turn, then the block; days default to Mon and Wed', async () => {
  const { seasonWeekForProposal } = await import('../components/coach-board/season-proposal.ts');
  const race = { goalId: 'r', name: 'Half', date: '2026-11-14', priority: 'B', replacesKeySession: false, replacesLong: true };
  const drafted = plan([week(1, '2026-11-08', { plannedKm: 90, longKm: 28, keySessionTurn: 'intervals', races: [race] }), week(2, '2026-11-15')]);
  const season = seasonWeekForProposal(drafted, drafted.weeks[0]);
  assert.equal(season.plannedKm, 90);
  assert.equal(season.totalWeeks, 2);
  assert.equal(season.keySession, 'intervals');
  assert.equal(season.secondSession, 'intervals');
  assert.equal(season.longRun, 'progressive_finish');
  assert.equal(season.keySessionDay, 1);
  assert.equal(season.secondSessionDay, 3);
  assert.deepEqual(season.races, [{ name: 'Half', date: '2026-11-14', distanceKm: null, priority: 'B', replacesKeySession: false, replacesLong: true }]);
});

test('a session reads with the km and the day the formulas gave it', () => {
  const computed = plan([week(1, '2026-11-08', { keySessionCode: 'INT · 5×1K', keySessionKm: 8.5, keySessionDay: 2 })]);
  const sessions = weekSessions(computed, computed.weeks[0]);
  assert.equal(sessions.key, 'INT · 5×1K');
  assert.match(sessions.keyText, /^\u2068INT · 5×1K\u2069: 8\.5 .+, .+$/);
  assert.equal(sessions.secondText, sessions.second);
});

test('a week too heavy for intervals reads as a tempo and an easy run with Strides', () => {
  const heavy = plan([week(1, '2026-11-08', {
    keySessionTurn: 'tempo_m', secondSessionTurn: 'intervals', keySessionKm: 12, keySessionDay: 2, marathonKmInKey: null, stridesDay: 4,
  })]);
  const sessions = weekSessions(heavy, heavy.weeks[0]);
  assert.equal(sessions.key, 'Tempo T');
  assert.equal(sessions.second, 'Easy with Strides');
  assert.match(sessions.secondText, /^\u2068Easy with Strides\u2069: [^0-9]+$/);

  const coach = plan([week(1, '2026-11-08', { stridesDay: 4, secondSession: 'hills' })]);
  assert.equal(weekSessions(coach, coach.weeks[0]).second, 'Hills');
});

test('a marathon-pace week with its km stays one', () => {
  const marathon = plan([week(1, '2026-11-08', { keySessionTurn: 'tempo_m', keySessionKm: 12, marathonKmInKey: 10 })]);
  assert.equal(weekSessions(marathon, marathon.weeks[0]).key, 'Tempo M');
});

test('every new warning of the formulas has its words', () => {
  for (const code of ['no_weekly_target', 'no_easy_pace', 'no_run_days', 'peak_not_reached', 'peak_long_not_reached', 'volume_low_for_distance'])
    assert.notEqual(warningText({ code, count: 70 }), '');
});

test('a recovery week says so once, in place of the words after a race', () => {
  assert.deepEqual(weekTags(week(1, '2026-11-08', { postRace: true, recovering: true })), ['Recovery week']);
  assert.deepEqual(weekTags(week(1, '2026-11-08', { postRace: true })), ['After race']);
});

test('half marathon pace shows in the long run of its week, and an edit of it is the coach\'s', () => {
  const half = plan([week(1, '2026-11-08', { halfMarathonKmInLong: 6 })]);
  assert.match(weekSessions(half, half.weeks[0]).longRun, /6 km at half marathon pace/);
  const [edited] = applyWeekEdit(half.weeks, { ...half.weeks[0], halfMarathonKmInLong: 7 });
  assert.equal(edited.sources.halfMarathonKmInLong, 'coach');
});

test('only a real change of distance clears the coach\'s blocks', () => {
  const chosen = [{ keySession: 'tempo_t' }];
  const untouched = [{ keySession: null }];
  assert.equal(blocksForDistance(chosen, 21.1, 21.1), chosen);
  assert.deepEqual(blocksForDistance(chosen, 21.1, 42.2), []);
  assert.equal(blocksForDistance(chosen, null, 42.2), chosen);
  assert.deepEqual(blocksForDistance(untouched, null, 42.2), []);
});

test('a plan saves the distance the coach set for its race', () => {
  assert.equal(toSaveRequest({ ...plan([]), raceDistanceKm: 15 }).raceDistanceKm, 15);
  assert.notEqual(warningText({ code: 'no_race_distance' }), '');
  assert.deepEqual(missingForNumbers([{ code: 'no_race_distance' }, { code: 'peak_not_reached', count: 70 }]).map((w) => w.code), ['no_race_distance']);
});

test('a week the easy days cannot carry says a double run is possible', () => {
  assert.deepEqual(weekTags(week(1, '2026-11-08', { doubleRunHelps: true })), ['Double run possible']);
  assert.deepEqual(weekTags(week(1, '2026-11-08')), []);
});

test('a week of its own overrides its block', () => {
  const own = plan([week(1, '2026-11-08', { keySessionCode: 'INT · 5×1K', longRun: 'easy' })]);
  const sessions = weekSessions(own, own.weeks[0]);
  assert.equal(sessions.key, 'INT · 5×1K');
  assert.equal(sessions.longRun, 'Easy');
});

test('position reads before, during and after the season', () => {
  const season = plan([week(1, '2026-11-01'), week(2, '2026-11-08')]);
  assert.equal(seasonPosition(season, '2026-10-30').state, 'before');
  const during = seasonPosition(season, '2026-11-10');
  assert.equal(during.state === 'during' && during.week.number, 2);
  assert.equal(seasonPosition(season, '2027-02-22').state, 'after');
});

test('the arc scales weeks with numbers and never invents a volume for the others', () => {
  const bars = arcBars(plan([
    week(1, '2026-11-01', { plannedKm: 100 }),
    week(2, '2026-11-08', { plannedKm: 50 }),
    week(3, '2026-11-15'),
    week(4, '2026-11-22', { deload: true }),
  ]));
  assert.equal(bars[0].height, 1);
  assert.equal(bars[1].height, 0.5);
  assert.equal(bars[2].pending, true);
  assert.ok(bars[3].height < bars[2].height, 'a lighter week stays shorter');
});

test('a coach number is marked as the coach\'s, and clearing it removes the mark', () => {
  const first = week(1, '2026-11-01');
  const edited = applyWeekEdit([first], { ...first, plannedKm: 90 });
  assert.equal(edited[0].sources.plannedKm, 'coach');
  const cleared = applyWeekEdit(edited, { ...edited[0], plannedKm: null });
  assert.equal(cleared[0].sources.plannedKm, undefined);
});

test('changing a lighter week by hand survives a rebuild', () => {
  const first = week(1, '2026-11-01');
  assert.equal(applyWeekEdit([first], { ...first, deload: true })[0].deloadByCoach, true);
  assert.equal(applyWeekEdit([first], { ...first, note: 'x' })[0].deloadByCoach, false);
});

test('parseKm reads comma decimals and rejects junk', () => {
  assert.equal(parseKm('12,5'), 12.5);
  assert.equal(parseKm(''), null);
  assert.equal(parseKm('abc'), null);
  assert.equal(parseKm('-3'), null);
});

test('shiftWeek moves whole weeks and the save request keeps the edits', () => {
  assert.equal(shiftWeek('2026-11-01', 1), '2026-11-08');
  assert.equal(shiftWeek('2026-11-01', -1), '2026-10-25');
  const season = plan([week(1, '2026-11-01', { plannedKm: 90 })]);
  assert.equal(toSaveRequest(season).weeks[0].plannedKm, 90);
});

test('the peak belongs to the plan: a save carries it', () => {
  const season = { ...plan([week(1, '2026-11-01')]), peakWeeklyKm: 140 };
  assert.equal(toSaveRequest(season).peakWeeklyKm, 140);
  assert.equal(toSaveRequest(plan([week(1, '2026-11-01')])).peakWeeklyKm, null);
});

const done = (weekStart: string, extra: Partial<SeasonWeekProgress> = {}): SeasonWeekProgress => ({
  number: 1,
  weekStart,
  finished: true,
  assignedKm: 0,
  doneKm: 0,
  ...extra,
});

test('every session kind has a label and the list ends with other', () => {
  for (const kind of SESSION_KINDS) assert.ok(sessionLabel(kind));
  assert.equal(SESSION_KINDS.at(-1), 'other');
});

test('a week reads its own choice, then whose turn it is, then the block', () => {
  const season = plan([week(1, '2026-11-01', { secondSessionTurn: 'hills' })]);
  assert.equal(weekSessions(season, season.weeks[0]).second, sessionLabel('hills'));
  assert.equal(weekSessions(season, { ...season.weeks[0], secondSession: 'fartlek' }).second, sessionLabel('fartlek'));
  assert.equal(weekSessions(season, { ...season.weeks[0], secondSessionTurn: null }).second, sessionLabel('intervals'));
});

test('a week with no second session shows nothing, and a taper session reads as short', () => {
  const season = plan([week(1, '2026-11-01', { secondSessionTurn: 'none' })]);
  assert.equal(weekSessions(season, season.weeks[0]).second, '');

  const taper = { ...season, blocks: [{ ...season.blocks[0], phase: 'taper' as const }] };
  const key = weekSessions(taper, week(1, '2026-11-01', { phase: 'taper' })).key;
  assert.notEqual(key, sessionLabel('tempo_t'));
  assert.ok(key.includes(sessionLabel('tempo_t')));
});

test('the progressive long run names the pace it ends at by the race', () => {
  assert.notEqual(longRunLabel('progressive_finish', null, 42.2), longRunLabel('progressive_finish', null, 21.1));
  assert.equal(longRunLabel('progressive_finish', null, 10), longRunLabel('progressive_finish', null, 21.1));
});

test('alternates keep the order they were picked and a second tap removes one', () => {
  assert.deepEqual(toggleAlternate(['hills'], 'fartlek'), ['hills', 'fartlek']);
  assert.deepEqual(toggleAlternate(['hills', 'fartlek'], 'hills'), ['fartlek']);
  assert.deepEqual(toggleAlternate(undefined, 'hills'), ['hills']);
  assert.equal(sessionWithAlternates('tempo_t', [], null), sessionLabel('tempo_t'));
  assert.ok(sessionWithAlternates('tempo_t', ['hills'], null).includes(sessionLabel('hills')));
});

test('a typed starting point goes out on a save', () => {
  const request = toSaveRequest({ ...plan([week(1, '2026-11-01')]), startingWeeklyKm: 40, startingLongestKm: 15 });
  assert.equal(request.startingWeeklyKm, 40);
  assert.equal(request.startingLongestKm, 15);
});

test('a bar fills with what was run and never past its top', () => {
  const season = plan([
    week(1, '2026-11-01', { plannedKm: 100 }),
    week(2, '2026-11-08', { plannedKm: 100 }),
    week(3, '2026-11-15', { plannedKm: 100 }),
    week(4, '2026-11-22'),
  ]);
  const bars = arcBars(season, {
    weeks: [
      done('2026-11-01', { doneKm: 80, status: 'one_missing', donePercent: 80 }),
      done('2026-11-08', { doneKm: 130, status: 'met' }),
      done('2026-11-15', { finished: false }),
      done('2026-11-22', { doneKm: 30 }),
    ],
  });
  assert.equal(bars[0].fill, 0.8);
  assert.equal(bars[0].status, 'one_missing');
  assert.equal(bars[1].fill, 1);
  assert.equal(bars[2].fill, null);
  assert.equal(bars[3].fill, null);
  assert.equal(arcBars(season)[0].fill, null);
});

test('a finished week with no runs shows an empty bar, not a missing one', () => {
  const season = plan([week(1, '2026-11-01', { plannedKm: 100 })]);
  assert.equal(arcBars(season, { weeks: [done('2026-11-01')] })[0].fill, 0);
});

test('km read to one decimal, and a session ahead has no tag', () => {
  assert.equal(shownKm(91.66), 91.7);
  assert.equal(shownKm(null), null);
  const session = { assignedWorkoutId: 'a', name: 'n', scheduledDate: '2026-11-02' };
  assert.equal(sessionDone({ ...session, status: 'partial' }), true);
  assert.equal(sessionDone({ ...session, status: 'missed' }), false);
  assert.equal(sessionDone({ ...session, status: 'planned' }), null);
});

test('a deviation names its reasons and weeks', () => {
  const text = deviationText({ reasons: ['volume', 'long_run'], fromWeek: 7, toWeek: 8 });
  assert.match(text, /7/);
  assert.match(text, /8/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import type { CoachNeedsAttentionItem, CoachPulse, CoachPulseAthlete } from '../api/planning-contracts';
import { buildInboxRows } from './coachInbox.ts';
import type { CoachDayAthlete } from '../api/day-report-contracts';
import {
  buildPulseTiles,
  buildWeekSegments,
  describeAttendance,
  describeSkippedPlan,
  describeWeekTrend,
  getAttendanceState,
  sortAttendance,
  describePulseWorkout,
  formatGreeting,
  formatMorningDate,
  formatMorningSummary,
  getDayPart,
  getPulseAthletes,
  getReasonSeverity,
  getRepSquares,
  getWeakestWorkout,
  groupMorningInbox,
  hebrewDayNumeral,
} from './coachMorning.ts';

// Sunday 25 Oct 2026, 08:00 local.
const SUNDAY_MORNING = new Date(2026, 9, 25, 8, 0);

test('greeting follows the hour and uses the first name only', () => {
  assert.equal(getDayPart(new Date(2026, 9, 25, 6)), 'morning');
  assert.equal(getDayPart(new Date(2026, 9, 25, 13)), 'afternoon');
  assert.equal(getDayPart(new Date(2026, 9, 25, 21)), 'evening');
  assert.equal(getDayPart(new Date(2026, 9, 25, 2)), 'evening');
  setLang('he');
  try {
    assert.equal(formatGreeting(SUNDAY_MORNING, 'אופיר בן נעים'), 'בוקר טוב, אופיר');
    assert.equal(formatGreeting(new Date(2026, 9, 25, 14), ''), 'צהריים טובים');
    assert.equal(formatGreeting(new Date(2026, 9, 25, 19), 'אופיר'), 'ערב טוב, אופיר');
  } finally {
    setLang('en');
  }
});

test('the date line has the weekday, the Gregorian and the Hebrew date', () => {
  assert.equal(hebrewDayNumeral(14), 'י״ד');
  assert.equal(hebrewDayNumeral(15), 'ט״ו');
  assert.equal(hebrewDayNumeral(16), 'ט״ז');
  assert.equal(hebrewDayNumeral(20), 'כ׳');
  assert.equal(hebrewDayNumeral(1), 'א׳');
  setLang('he');
  try {
    assert.equal(formatMorningDate(SUNDAY_MORNING), 'ראשון · 25 באוקטובר · י״ד בחשוון');
  } finally {
    setLang('en');
  }
});

test('severity: safety is urgent, a reply waits 12h before it turns urgent, planning gets important from Thursday', () => {
  assert.equal(getReasonSeverity('pain_reported', {}, SUNDAY_MORNING), 'urgent');
  assert.equal(getReasonSeverity('missed_key_session', {}, SUNDAY_MORNING), 'urgent');
  assert.equal(getReasonSeverity('new_comment', { occurredAt: '2026-10-25T03:00:00' }, SUNDAY_MORNING), 'important');
  assert.equal(getReasonSeverity('new_comment', { occurredAt: '2026-10-24T19:00:00' }, SUNDAY_MORNING), 'urgent');
  // Today is Sunday: a failed delivery for Sun or Mon is urgent, for Wed important.
  assert.equal(getReasonSeverity('delivery_failed', { rawDetail: 'Mon Tempo 8 km' }, SUNDAY_MORNING), 'urgent');
  assert.equal(getReasonSeverity('delivery_failed', { rawDetail: 'Wed Tempo 8 km' }, SUNDAY_MORNING), 'important');
  assert.equal(getReasonSeverity('away_conflict', { rawDetail: 'Sun Easy run, Tue Tempo' }, SUNDAY_MORNING), 'urgent');
  assert.equal(getReasonSeverity('away_conflict', { rawDetail: 'Tue Tempo' }, SUNDAY_MORNING), 'important');
  assert.equal(getReasonSeverity('no_upcoming_plan', {}, SUNDAY_MORNING), 'info');
  assert.equal(getReasonSeverity('no_upcoming_plan', {}, new Date(2026, 9, 29, 8)), 'important');
  assert.equal(getReasonSeverity('no_recent_run', { lastRunDate: '2026-10-17' }, SUNDAY_MORNING), 'info');
  assert.equal(getReasonSeverity('no_recent_run', { lastRunDate: '2026-10-14' }, SUNDAY_MORNING), 'important');
  assert.equal(getReasonSeverity('garmin_reconnect', {}, SUNDAY_MORNING), 'info');
  assert.equal(getReasonSeverity('app_moved', {}, SUNDAY_MORNING), 'info');
  assert.equal(getReasonSeverity('race_soon', {}, SUNDAY_MORNING), 'important');
});

const attention: CoachNeedsAttentionItem[] = [
  {
    athleteId: 'maya',
    displayName: 'Maya Peretz',
    reasons: ['pain_reported', 'no_upcoming_plan'],
    attentionItems: [
      { reason: 'pain_reported', occurredAt: '2026-10-25T06:40:00', detail: 'Right shin', handled: false },
      { reason: 'no_upcoming_plan', occurredAt: null, detail: null, handled: false },
    ],
  },
  {
    athleteId: 'dana',
    displayName: 'Dana Levi',
    reasons: ['missed_key_session'],
    attentionItems: [{ reason: 'missed_key_session', occurredAt: '2026-10-24', detail: 'Sat INTV', handled: false }],
  },
  {
    athleteId: 'yuval',
    displayName: 'Yuval Cohen',
    reasons: ['new_comment'],
    attentionItems: [{ reason: 'new_comment', occurredAt: '2026-10-25T05:00:00', detail: null, handled: false, threadKey: 'w:aw-1' }],
  },
  {
    athleteId: 'lior',
    displayName: 'Lior',
    reasons: ['garmin_reconnect'],
    attentionItems: [{ reason: 'garmin_reconnect', occurredAt: null, detail: null, handled: false }],
  },
];

test('one card per athlete, the most severe reason first, urgent cards oldest first', () => {
  const rows = buildInboxRows(attention);
  const proposal = { proposalId: 'p1', athleteId: 'yuval', athleteName: 'Yuval Cohen', createdAt: '2026-10-25T07:00:00' } as never;
  const groups = groupMorningInbox(rows, attention, [proposal], SUNDAY_MORNING);
  assert.deepEqual(groups.urgent.map((card) => card.athleteId), ['dana', 'maya']);
  assert.deepEqual(groups.important.map((card) => card.athleteId), ['yuval']);
  assert.deepEqual(groups.info.map((card) => card.athleteId), ['lior']);
  const maya = groups.urgent[1];
  assert.deepEqual(maya.items.map((item) => item.kind === 'attention' ? item.row.reason : 'proposal'), ['pain_reported', 'no_upcoming_plan']);
  const yuval = groups.important[0];
  assert.equal(yuval.items.length, 2);
  assert.equal(yuval.items[0].kind, 'attention');
  assert.equal(yuval.items[0].kind === 'attention' ? yuval.items[0].threadKey : null, 'w:aw-1');
  // Handled rows are not cards.
  const handled = buildInboxRows(attention, { 'lior::garmin_reconnect': true });
  assert.equal(groupMorningInbox(handled, attention, [], SUNDAY_MORNING).info.length, 0);
});

test('the summary line counts urgent and important cards and who ran today', () => {
  const groups = groupMorningInbox(buildInboxRows(attention), attention, [], SUNDAY_MORNING);
  assert.equal(formatMorningSummary(groups, { done: 13, total: 18 }), '2 urgent, 1 important waiting for you · 13/18 ran today');
  const empty = { urgent: [], important: [], info: [] };
  assert.equal(formatMorningSummary(empty, { done: 13, total: 18 }), 'Everything is handled · 13/18 ran today');
  assert.equal(formatMorningSummary(empty, null), 'Everything is handled');
  setLang('he');
  try {
    assert.equal(formatMorningSummary(groups, { done: 13, total: 18 }), '2 דחופים, חשוב אחד מחכים לך · 13/18 רצו היום');
    assert.equal(formatMorningSummary({ urgent: [], important: groups.important, info: [] }), 'חשוב אחד מחכה לך');
  } finally {
    setLang('en');
  }
});

function athlete(overrides: Partial<CoachPulseAthlete>): CoachPulseAthlete {
  return {
    athleteId: 'a', displayName: 'A', repsHit: 0, repsTotal: 0, repsFast: 0, mainPartCompliance: null,
    keyDone: 0, keyDue: 0, keyMissed: 0, onTrack: false, workouts: [], ...overrides,
  };
}

const pulse: CoachPulse = {
  repsHit: 112, repsTotal: 130, repsFast: 12, mainPartCompliance: 0.862, mainPartComplianceBaseline: 0.82,
  fastRate: 0.092, fastAthleteCount: 3, keyDone: 11, keyDue: 13, keyPlanned: 16, trackedCount: 16, onTrackCount: 12, target: 0.8,
  athletes: [
    athlete({ athleteId: 'ch', displayName: 'Chananel Avraham', repsHit: 2, repsTotal: 6, repsFast: 3, mainPartCompliance: 0.333, keyDone: 1, keyDue: 1 }),
    athlete({ athleteId: 'om', displayName: 'Omer Biton', repsHit: 2, repsTotal: 3, repsFast: 0, mainPartCompliance: 0.667, keyDone: 1, keyDue: 1 }),
    athlete({ athleteId: 'da', displayName: 'Dana Levi', keyDue: 1, keyMissed: 1 }),
    athlete({ athleteId: 'ok', displayName: 'Ok Runner', repsHit: 8, repsTotal: 8, mainPartCompliance: 1, keyDone: 1, keyDue: 1, onTrack: true }),
  ],
};

test('pulse: 3 tiles on the phone, on-track joins on a wide screen', () => {
  const tiles = buildPulseTiles(pulse);
  assert.deepEqual(tiles.map((tile) => tile.key), ['mainPart', 'key', 'fast']);
  assert.equal(tiles[0].value, '86%');
  assert.equal(tiles[0].sub, '▲ 4 vs 4 weeks');
  assert.equal(tiles[0].trend, 'up');
  assert.equal(tiles[0].subWide, '112/130 reps');
  assert.equal(tiles[1].value, '11');
  assert.equal(tiles[1].suffix, '/13');
  assert.equal(tiles[1].sub, '2 not done');
  assert.equal(tiles[1].subWide, 'Dana');
  assert.equal(tiles[2].value, '9%');
  assert.equal(tiles[2].alert, true, 'more than 2 fast athletes');
  const wide = buildPulseTiles(pulse, { wide: true });
  assert.equal(wide.length, 4);
  assert.equal(wide[3].value, '12');
  assert.equal(wide[3].suffix, '/16');
  assert.equal(wide[3].sub, '4 off track');
});

test('pulse: a week without quality sessions says so instead of 0%', () => {
  const empty: CoachPulse = { ...pulse, repsHit: 0, repsTotal: 0, repsFast: 0, mainPartCompliance: null, fastRate: null, fastAthleteCount: 0, keyDone: 0, keyDue: 0, keyPlanned: 0, trackedCount: 0, onTrackCount: 0, athletes: [] };
  const tiles = buildPulseTiles(empty, { wide: true });
  assert.ok(tiles.every((tile) => tile.value === null && !tile.canOpen));
  assert.equal(tiles[0].sub, 'No quality sessions yet');
});

test('pulse sheet: athletes below target weakest first, squares per rep and words', () => {
  assert.deepEqual(getPulseAthletes(pulse, 'mainPart').map((row) => row.athleteId), ['ch', 'om']);
  assert.deepEqual(getPulseAthletes(pulse, 'key').map((row) => row.athleteId), ['da']);
  assert.deepEqual(getPulseAthletes(pulse, 'fast').map((row) => row.athleteId), ['ch']);
  assert.deepEqual(getPulseAthletes(pulse, 'onTrack').map((row) => row.athleteId), ['ch', 'om', 'da']);

  const workout = { assignedWorkoutId: 'w', name: 'INTV', code: 'INTV·6×1K@10K', scheduledDate: '2026-10-22', executionStatus: 'partial', repsHit: 2, repsTotal: 6, repsFast: 3 };
  assert.deepEqual(getRepSquares(workout), ['hit', 'hit', 'fast', 'fast', 'fast', 'slow']);
  assert.equal(describePulseWorkout(workout), '3 fast, 1 slow');
  assert.equal(describePulseWorkout({ ...workout, repsHit: 6, repsFast: 0 }), 'All in range');
  assert.equal(describePulseWorkout({ ...workout, executionStatus: 'missed', repsTotal: null }), 'Not done');

  const weak = getWeakestWorkout(athlete({ workouts: [
    { ...workout, assignedWorkoutId: 'good', repsHit: 6, repsFast: 0 },
    { ...workout, assignedWorkoutId: 'bad' },
  ] }));
  assert.equal(weak?.assignedWorkoutId, 'bad');
});

const dayAthlete = (displayName: string, status: CoachDayAthlete['status'], extra: Partial<CoachDayAthlete> = {}) => ({
  displayName,
  status,
  unplannedRuns: [] as CoachDayAthlete['unplannedRuns'],
  complianceScore: null as number | null,
  plannedKm: 0,
  actualKm: 0,
  ...extra,
});

test('today grid: problems first, then done, planned, unplanned and rest; the line under each avatar', () => {
  const run = { activityId: 'r1', name: 'Run', distanceKm: 6.2, durationSeconds: 1900, avgPaceSecondsPerKm: null, avgHr: null, feedback: null };
  const rows = [
    dayAthlete('Rest Ron', 'rest'),
    dayAthlete('Free Fay', 'rest', { unplannedRuns: [run] }),
    dayAthlete('Planned Pat', 'pending', { plannedKm: 12 }),
    dayAthlete('Done Dana', 'completed', { complianceScore: 0.84, actualKm: 10 }),
    dayAthlete('Part Paz', 'partial', { actualKm: 4.5 }),
    dayAthlete('Miss Moe', 'missed', { plannedKm: 8 }),
  ];
  assert.deepEqual(sortAttendance(rows).map((row) => row.displayName), ['Miss Moe', 'Done Dana', 'Part Paz', 'Planned Pat', 'Free Fay', 'Rest Ron']);
  assert.equal(getAttendanceState(rows[1]), 'unplanned');
  assert.equal(getAttendanceState(rows[2]), 'planned');
  // km only (owner 2026-12-09): no compliance percent under the avatar.
  assert.equal(describeAttendance(rows[3]), '10 km');
  assert.equal(describeAttendance(rows[4]), '4.5 km');
  assert.equal(describeAttendance(rows[1]), '6.2 km');
  assert.equal(describeAttendance(rows[2]), '~12 km');
  assert.equal(describeAttendance(rows[5]), '~8 km');
  assert.equal(describeAttendance(rows[0]), 'Rest');
});

test('today grid: an athlete who ran today shows the km run, not the sum of the planned workouts (Idan, 2026-12-09)', () => {
  // Monday's fartlek (6.65 km) run today for 5.19 km, and today's hills (6.99 km) still to run: the report's
  // plannedKm is 13.64, which showed "14 km".
  const idan = dayAthlete('Idan', 'pending', { plannedKm: 13.64, actualKm: 5.19 });
  assert.equal(describeAttendance(idan), '5.2 km');
  const both = dayAthlete('Both', 'completed', {
    actualKm: 8,
    unplannedRuns: [{ activityId: 'r2', name: 'Run', distanceKm: 3, durationSeconds: 900, avgPaceSecondsPerKm: null, avgHr: null, feedback: null }],
  });
  assert.equal(describeAttendance(both), '11 km');
});

test('today grid: the ring tells what was run, never "planned" over the km of another run (Ofir, 2026-12-21)', () => {
  const easy = { activityId: 'r3', name: 'Run', distanceKm: 12, durationSeconds: 3600, avgPaceSecondsPerKm: null, avgHr: null, feedback: null };
  const tempo = { activityId: null, plannedDistanceKm: 27.7 };
  // The tempo still to run and 12 km easy run instead: unplanned, 12 km; the computer's note names the tempo.
  const ofir = dayAthlete('Ofir', 'pending', { plannedKm: 27.7, unplannedRuns: [easy], workouts: [tempo] as never });
  assert.equal(getAttendanceState(ofir), 'unplanned');
  assert.equal(describeAttendance(ofir), '12 km');
  assert.equal(describeSkippedPlan(ofir), 'Planned \u2066~28\u2069 km');
  // The day ended: the tempo is missed, the line still says what was run.
  const ended = { ...ofir, status: 'missed' as const };
  assert.equal(getAttendanceState(ended), 'missed');
  assert.equal(describeSkippedPlan(ended), 'Planned \u2066~28\u2069 km');
  // Wednesday's workout run on Tuesday from the watch, Tuesday's easy run not yet: done.
  const early = dayAthlete('Early', 'pending', { plannedKm: 20, actualKm: 14, workouts: [{ activityId: 'r4', plannedDistanceKm: 14 }, { activityId: null, plannedDistanceKm: 6 }] as never });
  assert.equal(getAttendanceState(early), 'completed');
  assert.equal(describeAttendance(early), '14 km');
  assert.equal(describeSkippedPlan(early), null);
  // No run yet: planned, with the estimate.
  const waiting = dayAthlete('Waiting', 'pending', { plannedKm: 7.5, workouts: [{ activityId: null, plannedDistanceKm: 7.5 }] as never });
  assert.equal(getAttendanceState(waiting), 'planned');
  assert.equal(describeAttendance(waiting), '~7.5 km');
});

test('group week: segments skip empty parts; the trend is a sentence on ratios only', () => {
  const segments = buildWeekSegments({ completedCount: 70, partialCount: 8, missedCount: 0, upcomingCount: 25 });
  assert.deepEqual(segments.map((segment) => [segment.key, segment.count]), [['completed', 78], ['upcoming', 25]]);
  assert.equal(segments[1].label, '25 expected');
  // Older backend without completedCount: done holds the partial runs already.
  assert.equal(buildWeekSegments({ doneCount: 10, partialCount: 3 })[0].count, 10);

  const previousWeek = { weekStart: '2026-10-11', doneCount: 40, dueCount: 48, distanceKm: 700, teamAdherence: 0.84, teamCompliance: 0.81 };
  assert.equal(
    describeWeekTrend({ teamAdherence: 0.9, teamCompliance: 0.82, previousWeek }),
    'Adherence rose from 84% to 90%',
  );
  assert.match(describeWeekTrend({ teamAdherence: 0.7, teamCompliance: null, previousWeek }) ?? '', /^Adherence fell from 84% to 70%$/);
  assert.equal(describeWeekTrend({ teamAdherence: 0.9, teamCompliance: 0.8, previousWeek: null }), null);
});

test('severity reads the workout dates when the server sends them, not the English weekday', () => {
  assert.equal(getReasonSeverity('delivery_failed', { workoutDates: ['2026-10-26'] }, SUNDAY_MORNING), 'urgent');
  assert.equal(getReasonSeverity('delivery_failed', { workoutDates: ['2026-10-28'], rawDetail: 'Sun Tempo' }, SUNDAY_MORNING), 'important');
  assert.equal(getReasonSeverity('away_conflict', { workoutDates: ['2026-10-27', '2026-10-25'] }, SUNDAY_MORNING), 'urgent');
  assert.equal(getReasonSeverity('away_conflict', { workoutDates: ['2026-10-27'] }, SUNDAY_MORNING), 'important');
});

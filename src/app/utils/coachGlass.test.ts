import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRosterRows,
  buildTrainingLoadBars,
  buildWeekWorkoutRows,
  canGoToNextWeek,
  canLinkRun,
  DEFAULT_ROSTER_SORT,
  defaultSortDirection,
  ROSTER_SORT_OPTIONS,
  describeAttentionReason,
  describeCoachZoneMethod,
  describeGarminStatus,
  filterRosterRows,
  formatCompliance,
  formatLastRun,
  formatShortDay,
  formatWeekRange,
  getComplianceTone,
  getUnplannedRuns,
  getWeekStart,
  hasAnyTrainingLoad,
  isEndpointUnavailable,
  readCompliancePercent,
  shiftWeek,
  sortRosterRows,
  toZoneEditorRows,
  updateZoneEditorRow,
  validateZoneEditor,
  type ZoneEditorRow,
} from './coachGlass.ts';

test('weeks start on Sunday and navigate by seven days', () => {
  assert.equal(getWeekStart('2026-10-14'), '2026-10-11');
  assert.equal(getWeekStart('2026-10-11'), '2026-10-11');
  assert.equal(getWeekStart('2026-10-17'), '2026-10-11');
  assert.equal(shiftWeek('2026-10-11', -1), '2026-10-04');
  assert.equal(shiftWeek('2026-10-14', 1), '2026-10-18');
  assert.equal(shiftWeek('2026-12-27', 1), '2027-01-03');
});

test('next week stops at the current week', () => {
  assert.equal(canGoToNextWeek('2026-10-04', '2026-10-11'), true);
  assert.equal(canGoToNextWeek('2026-10-11', '2026-10-14'), false);
});

test('week and day labels', () => {
  assert.equal(formatWeekRange('2026-10-11'), 'Oct 11 – Oct 17');
  assert.equal(formatWeekRange('2026-12-27'), 'Dec 27, 2026 – Jan 2, 2027');
  assert.equal(formatShortDay('2026-10-12'), 'Mon 12');
  assert.equal(formatWeekRange('bad'), '');
});

test('last run reads as relative days, then a date', () => {
  assert.equal(formatLastRun('2026-10-15', '2026-10-15'), 'Today');
  assert.equal(formatLastRun('2026-10-14', '2026-10-15'), 'Yesterday');
  assert.equal(formatLastRun('2026-10-12', '2026-10-15'), '3 days ago');
  assert.equal(formatLastRun('2026-10-06', '2026-10-15'), 'Oct 6');
  assert.equal(formatLastRun(null, '2026-10-15'), null);
});

test('compliance formatting and tone never invent a value', () => {
  assert.equal(formatCompliance(0.842), '84%');
  assert.equal(formatCompliance(null), null);
  assert.equal(readCompliancePercent({ scorePercent: 74, score: 0.742 }), 74);
  assert.equal(readCompliancePercent({ score: 0.5 }), 50);
  assert.equal(readCompliancePercent(null), null);
  assert.equal(getComplianceTone(0.52), 'missed');
  assert.equal(getComplianceTone(0.7), 'partial');
  assert.equal(getComplianceTone(0.9), 'actual');
  assert.equal(getComplianceTone(undefined), null);
});

test('attention reasons and Garmin status labels', () => {
  assert.equal(describeAttentionReason('missed_workouts'), 'Missed workouts');
  assert.equal(describeAttentionReason('no_recent_run'), 'No run in 7 days');
  assert.equal(describeAttentionReason('something_new'), 'Needs attention');
  assert.deepEqual(describeGarminStatus('needs_reconnect'), { label: 'Reconnect', tone: 'partial' });
  assert.equal(describeGarminStatus(null), null);
});

test('404 and 501 are "not available yet"; other errors are not', () => {
  assert.equal(isEndpointUnavailable({ response: { status: 404 } }), true);
  assert.equal(isEndpointUnavailable({ response: { status: 501 } }), true);
  assert.equal(isEndpointUnavailable({ response: { status: 500 } }), false);
  assert.equal(isEndpointUnavailable(new Error('network')), false);
});

const athletes = [
  { athleteId: 'a1', displayName: 'Dana Runner', email: 'dana@example.com' },
  { athleteId: 'a2', firstName: 'Yoni', lastName: 'Levi', email: 'yoni@example.com' },
  { athleteId: 'a3', displayName: 'Avi', email: 'avi@example.com' },
];

const roster = [
  { athleteId: 'a1', groupId: 'g1', groupName: 'Advanced', groupIds: ['g1'], vdot: 50, weekDistanceKm: 34.2, weekTargetKm: 40, weekTargetProgress: 0.855, weekCompliance: 0.88, lastRunDate: '2026-10-14', garminStatus: 'connected', flags: [] },
  { athleteId: 'a2', groupId: 'g2', groupName: 'Beginners', groupIds: ['g2'], vdot: null, weekDistanceKm: 5, weekTargetKm: null, weekTargetProgress: null, weekCompliance: 0.52, lastRunDate: '2026-10-01', garminStatus: 'needs_reconnect', flags: ['low_compliance', 'garmin_reconnect'] },
];

test('roster rows join stats by athlete and keep unknown stats null', () => {
  const rows = buildRosterRows(athletes, roster, [{ groupId: 'g1', name: 'Advanced', memberAthleteIds: ['a3'] }]);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].name, 'Yoni Levi');
  assert.equal(rows[0].hasStats, true);
  const avi = rows[2];
  assert.equal(avi.hasStats, false);
  assert.equal(avi.weekDistanceKm, null);
  assert.equal(avi.weekCompliance, null);
  assert.deepEqual(avi.groupIds, ['g1']);
  assert.equal(avi.groupName, 'Advanced');
});

test('roster rows keep adherence and execution apart', () => {
  const rows = buildRosterRows(athletes, [
    { ...roster[0], weekAdherence: 0.75, doneCount: 3, missedCount: 1, dueCount: 4, plannedCount: 5 },
    { ...roster[1] },
  ]);
  assert.equal(rows[0].weekAdherence, 0.75);
  assert.equal(rows[0].weekCompliance, 0.88);
  assert.equal(rows[0].dueCount, 4);
  // An older roster without the new fields leaves them null, never a made-up 0.
  assert.equal(rows[1].weekAdherence, null);
  assert.equal(rows[1].dueCount, null);
});

test('roster defaults to needs attention first: most urgent reason, then most reasons, then name', () => {
  const rows = buildRosterRows(
    [...athletes, { athleteId: 'a4', displayName: 'Ben' }, { athleteId: 'a5', displayName: 'Carl' }],
    [
      ...roster,
      { athleteId: 'a4', flags: ['delivery_failed'] },
      { athleteId: 'a5', flags: ['garmin_reconnect', 'no_recent_run'] },
    ],
  );
  assert.equal(DEFAULT_ROSTER_SORT, 'attention');
  assert.equal(defaultSortDirection('attention'), 'asc');
  assert.equal(ROSTER_SORT_OPTIONS[0].label, 'Attention first');
  // Ben (failed delivery) > Yoni (low_compliance + reconnect) > Carl (reconnect + no run); no flags last by name.
  assert.deepEqual(sortRosterRows(rows, 'attention', 'asc').map((row) => row.name), ['Ben', 'Yoni Levi', 'Carl', 'Avi', 'Dana Runner']);
  // Reversed, athletes without a reason still stay last.
  assert.deepEqual(sortRosterRows(rows, 'attention', 'desc').map((row) => row.name), ['Carl', 'Yoni Levi', 'Ben', 'Avi', 'Dana Runner']);
});

test('roster needs attention first uses the full B5 order: pain and a missed key session come early', () => {
  const rows = buildRosterRows(
    [
      { athleteId: 'b1', displayName: 'Ben' },
      { athleteId: 'b2', displayName: 'Carl' },
      { athleteId: 'b3', displayName: 'Dana' },
      { athleteId: 'b4', displayName: 'Eli' },
      { athleteId: 'b5', displayName: 'Fay' },
      { athleteId: 'b6', displayName: 'Gil' },
    ],
    [
      { athleteId: 'b1', flags: ['missed_workouts', 'low_adherence'] },
      { athleteId: 'b2', flags: ['load_spike'] },
      { athleteId: 'b3', flags: ['pain_reported'] },
      { athleteId: 'b4', flags: ['no_upcoming_plan'] },
      { athleteId: 'b5', flags: ['missed_key_session'] },
      // Only handled reasons: nothing open, so with the athletes who need nothing.
      { athleteId: 'b6', flags: [], handledReasons: ['delivery_failed'] },
    ],
  );
  assert.deepEqual(sortRosterRows(rows, 'attention', 'asc').map((row) => row.name), ['Dana', 'Fay', 'Ben', 'Eli', 'Carl', 'Gil']);
  assert.deepEqual(filterRosterRows(rows, { view: 'attention' }).map((row) => row.name).sort(), ['Ben', 'Carl', 'Dana', 'Eli', 'Fay']);
});

test('roster rows carry handled reasons apart from open ones, and the week strip days', () => {
  const weekDays = [
    { date: '2026-10-11', status: 'done' },
    { date: '2026-10-12', status: 'missed' },
  ];
  const [row] = buildRosterRows([athletes[0]], [{
    athleteId: 'a1',
    flags: ['pain_reported'],
    handledReasons: ['no_recent_run'],
    attentionItems: [
      { reason: 'pain_reported', occurredAt: '2026-10-14', detail: 'Knee', handled: false },
      { reason: 'missed_workouts', occurredAt: '2026-10-13', detail: 'Tempo', handled: true },
      // Reopened since: open wins over a stale handled flag.
      { reason: 'pain_reported', occurredAt: '2026-10-01', detail: null, handled: true },
    ],
    weekDays,
  }]);
  assert.deepEqual(row.flags, ['pain_reported']);
  assert.deepEqual(row.handledReasons, ['missed_workouts', 'no_recent_run']);
  assert.deepEqual(row.weekDays, weekDays);
  // An older roster: no handled reasons, no days.
  const [old] = buildRosterRows([athletes[1]], [roster[1]]);
  assert.deepEqual(old.handledReasons, []);
  assert.deepEqual(old.weekDays, []);
});

test('roster sorts by adherence apart from execution', () => {
  const rows = buildRosterRows(athletes, [
    { ...roster[0], weekAdherence: 0.5, weekCompliance: 0.95 },
    { ...roster[1], weekAdherence: 1, weekCompliance: 0.52 },
  ]);
  assert.deepEqual(sortRosterRows(rows, 'adherence', 'desc').map((row) => row.athleteId), ['a2', 'a1', 'a3']);
  assert.deepEqual(sortRosterRows(rows, 'compliance', 'desc').map((row) => row.athleteId), ['a1', 'a2', 'a3']);
});

test('roster rows without the D3 roster fall back to planning groups', () => {
  const rows = buildRosterRows(athletes, null, [
    { groupId: 'g9', name: 'Old', memberAthleteIds: ['a1'], status: 'archived' },
    { groupId: 'g2', name: 'Beginners', memberAthleteIds: ['a1'] },
  ]);
  assert.deepEqual(rows[0].groupIds, ['g2']);
  assert.equal(rows.every((row) => !row.hasStats && row.flags.length === 0), true);
});

test('roster filters by group, view and search', () => {
  const rows = buildRosterRows(athletes, roster);
  assert.deepEqual(filterRosterRows(rows, { groupId: 'g1' }).map((row) => row.athleteId), ['a1']);
  assert.deepEqual(filterRosterRows(rows, { view: 'attention' }).map((row) => row.athleteId), ['a2']);
  assert.deepEqual(filterRosterRows(rows, { view: 'paused' }), []);
  const paused = rows.map((row) => (row.athleteId === 'a3' ? { ...row, tile: { ...row.tile, coachStatus: 'injured' } } : row)) as typeof rows;
  assert.deepEqual(filterRosterRows(paused, { view: 'paused' }).map((row) => row.athleteId), ['a3']);
  assert.deepEqual(filterRosterRows(rows, { search: '  AVI ' }).map((row) => row.athleteId), ['a3']);
  assert.deepEqual(filterRosterRows(rows, { search: 'beginners' }).map((row) => row.athleteId), ['a2']);
});

test('roster sort keeps rows without a value last in both directions', () => {
  const rows = buildRosterRows(athletes, roster);
  assert.deepEqual(sortRosterRows(rows, 'compliance', 'desc').map((row) => row.athleteId), ['a1', 'a2', 'a3']);
  assert.deepEqual(sortRosterRows(rows, 'compliance', 'asc').map((row) => row.athleteId), ['a2', 'a1', 'a3']);
  assert.deepEqual(sortRosterRows(rows, 'vdot', 'asc').map((row) => row.athleteId), ['a1', 'a3', 'a2']);
  assert.deepEqual(sortRosterRows(rows, 'name', 'asc').map((row) => row.name), ['Avi', 'Dana Runner', 'Yoni Levi']);
  assert.deepEqual(sortRosterRows(rows, 'lastRun', 'desc').map((row) => row.athleteId), ['a1', 'a2', 'a3']);
});

const profile = {
  zones: {
    method: 'lthr',
    available: true,
    zones: [
      { zone: 1, lowBpm: null, highBpm: 144 },
      { zone: 2, lowBpm: 145, highBpm: 152 },
      { zone: 3, lowBpm: 153, highBpm: 161 },
      { zone: 4, lowBpm: 162, highBpm: 170 },
      { zone: 5, lowBpm: 171, highBpm: null },
    ],
  },
  customZones: null,
};

test('zone editor prefills from the override, else the computed zones', () => {
  const rows = toZoneEditorRows(profile);
  assert.deepEqual(rows[0], { zone: 1, low: '', high: '144' });
  assert.deepEqual(rows[4], { zone: 5, low: '171', high: '' });
  const custom = toZoneEditorRows({ ...profile, customZones: { zones: [1, 2, 3, 4, 5].map((zone) => ({ zone, lowBpm: 100 + zone * 10, highBpm: 109 + zone * 10 })) } });
  assert.deepEqual(custom[0], { zone: 1, low: '110', high: '119' });
  assert.equal(toZoneEditorRows(null).length, 5);
});

test('zone editor keeps zones contiguous when a bound changes', () => {
  let rows = toZoneEditorRows(profile);
  rows = updateZoneEditorRow(rows, 1, 'high', '155');
  assert.equal(rows[2].low, '156');
  rows = updateZoneEditorRow(rows, 3, 'low', '160');
  assert.equal(rows[2].high, '159');
  rows = updateZoneEditorRow(rows, 0, 'high', '');
  assert.equal(rows[1].low, '145');
});

const validRows: ZoneEditorRow[] = [
  { zone: 1, low: '100', high: '119' },
  { zone: 2, low: '120', high: '139' },
  { zone: 3, low: '140', high: '159' },
  { zone: 4, low: '160', high: '174' },
  { zone: 5, low: '175', high: '195' },
];

test('zone editor validation mirrors the backend rules', () => {
  const ok = validateZoneEditor(validRows);
  assert.deepEqual(ok.payload?.zones[0], { zone: 1, lowBpm: 100, highBpm: 119 });
  assert.equal(ok.payload?.zones.length, 5);

  const gap = validateZoneEditor(validRows.map((row, index) => (index === 2 ? { ...row, low: '141' } : row)));
  assert.equal(gap.payload, null);
  assert.match(gap.rowErrors[2], /must start at 140/);

  const inverted = validateZoneEditor(validRows.map((row, index) => (index === 4 ? { ...row, high: '170' } : row)));
  assert.match(inverted.rowErrors[4], /low bound/);

  const range = validateZoneEditor(validRows.map((row, index) => (index === 0 ? { ...row, low: '20' } : row)));
  assert.match(range.rowErrors[0], /between 30 and 250/);

  const empty = validateZoneEditor(validRows.map((row, index) => (index === 0 ? { ...row, low: '' } : row)));
  assert.match(empty.rowErrors[0], /whole bpm/);

  assert.equal(validateZoneEditor(validRows.slice(0, 4)).payload, null);
});

test('zone method labels speak to the coach', () => {
  assert.equal(describeCoachZoneMethod('custom'), 'Set by coach');
  assert.equal(describeCoachZoneMethod('hrr'), 'Karvonen (heart-rate reserve)');
  assert.equal(describeCoachZoneMethod(undefined), 'Calculated');
});

test('training load bars scale to the busiest week', () => {
  const bars = buildTrainingLoadBars([
    { weekStart: '2026-09-27', weekEnd: '2026-10-03', isCurrentWeek: false, trimp: 200, runCount: 3, activitiesWithoutHr: 0 },
    { weekStart: '2026-10-04', weekEnd: '2026-10-10', isCurrentWeek: false, trimp: 0, runCount: 0, activitiesWithoutHr: 0 },
    { weekStart: '2026-10-11', weekEnd: '2026-10-17', isCurrentWeek: true, trimp: 4, runCount: 1, activitiesWithoutHr: 1 },
  ]);
  assert.deepEqual(bars.map((bar) => bar.heightPercent), [100, 0, 4]);
  assert.equal(bars[2].isCurrentWeek, true);
  assert.equal(bars[0].label, 'Sep 27');
  assert.equal(hasAnyTrainingLoad(bars), true);
  assert.equal(hasAnyTrainingLoad(buildTrainingLoadBars(undefined)), false);
});

const summary = {
  weekStart: '2026-10-11',
  days: [
    {
      date: '2026-10-11',
      planned: [{ assignedWorkoutId: 'aw-1', name: '6 x 800m', scheduledDate: '2026-10-11', executionStatus: 'partial' as const, activityId: 'r1', plannedDistanceKm: 10.4, compliance: { scorePercent: 74, stepsHit: 4, stepsTotal: 6 } }],
      activities: [{ activityId: 'r1', distanceKm: 10, executionStatus: 'partial' as const, assignedWorkoutId: 'aw-1' }],
    },
    {
      date: '2026-10-12',
      planned: [{ assignedWorkoutId: 'aw-2', name: 'Easy', scheduledDate: '2026-10-12', executionStatus: 'missed' as const, activityId: null }],
      activities: [{ activityId: 'r2', distanceKm: 6, executionStatus: 'unplanned' as const }],
    },
    {
      date: '2026-10-16',
      planned: [{ assignedWorkoutId: 'aw-3', name: 'Long', scheduledDate: '2026-10-16', executionStatus: 'planned' as const }],
      activities: [],
    },
  ],
};

test('week rows join planned items to their linked run', () => {
  const rows = buildWeekWorkoutRows(summary);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].actualDistanceKm, 10);
  assert.equal(rows[0].compliancePercent, 74);
  assert.equal(rows[0].stepsHit, 4);
  assert.equal(rows[1].actualDistanceKm, null);
  assert.deepEqual(buildWeekWorkoutRows(null), []);
});

// Owner 2026-11-28 (Chen): the Saturday easy run was run on Friday; the week showed it on Saturday and Friday as rest.
test('a done workout shows on the day it was run; its planned day is kept for the trace', () => {
  const week = {
    weekStart: '2026-11-22',
    days: [
      { date: '2026-11-27', planned: [], activities: [{ activityId: 'r-fri', localDate: '2026-11-27', distanceKm: 4.55, assignedWorkoutId: 'aw-sat' }] },
      {
        date: '2026-11-28',
        planned: [
          { assignedWorkoutId: 'aw-sat', name: 'EASY·30m', scheduledDate: '2026-11-28', executionStatus: 'completed' as const, activityId: 'r-fri' },
          { assignedWorkoutId: 'aw-old', name: 'Long', scheduledDate: '2026-11-28', executionStatus: 'completed' as const, activityId: 'r-x', completedOnDate: '2026-11-26' },
          { assignedWorkoutId: 'aw-next', name: 'Easy', scheduledDate: '2026-11-28', executionStatus: 'planned' as const, activityId: null },
        ],
        activities: [],
      },
    ],
  };
  const rows = buildWeekWorkoutRows(week);
  assert.deepEqual(rows.map((row) => [row.assignedWorkoutId, row.date, row.plannedDate]), [
    ['aw-sat', '2026-11-27', '2026-11-28'],
    ['aw-old', '2026-11-26', '2026-11-28'],
    ['aw-next', '2026-11-28', '2026-11-28'],
  ]);
  assert.equal(rows[0].actualDistanceKm, 4.55);
});

test('link picker offers unplanned runs; only unlinked, started workouts can be linked', () => {
  const runs = getUnplannedRuns(summary);
  assert.deepEqual(runs.map((run) => run.activityId), ['r2']);
  assert.equal(runs[0].localDate, '2026-10-12');
  const rows = buildWeekWorkoutRows(summary);
  assert.equal(canLinkRun(rows[0], '2026-10-14'), false);
  assert.equal(canLinkRun(rows[1], '2026-10-14'), true);
  assert.equal(canLinkRun(rows[2], '2026-10-14'), false);
  assert.equal(canLinkRun(rows[2], '2026-10-16'), true);
});

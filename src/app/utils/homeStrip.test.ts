import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGreeting, buildWeekProgress, buildWeekStrip } from './homeStrip.ts';
import { setLang } from '../i18n/i18n.ts';

// Week of Sunday 2026-10-18, "today" is Wednesday the 21st.
const WEEK_START = '2026-10-18';
const TODAY = '2026-10-21';

function point(date: string, current: number, comparison: number) {
  return { currentDate: date, currentDistanceKm: current, comparisonDistanceKm: comparison };
}

const MILEAGE = [
  point('2026-10-18', 8, 6),
  point('2026-10-19', 0, 0),
  point('2026-10-20', 13, 11),
  point('2026-10-21', 0, 5),
  point('2026-10-22', 0, 0),
  point('2026-10-23', 0, 0),
  point('2026-10-24', 0, 14),
];

function workout(date: string, executionStatus: string | null, extra: Record<string, unknown> = {}) {
  return { scheduledDate: date, executionStatus, type: 'planned', assignedWorkoutId: `a-${date}`, ...extra };
}

test('the week strip has seven days from Sunday, marks today and the state of each day', () => {
  const days = buildWeekStrip({
    weekStart: WEEK_START,
    todayKey: TODAY,
    mileage: MILEAGE,
    workouts: [
      workout('2026-10-18', 'completed'),
      workout('2026-10-20', 'partial'),
      workout('2026-10-21', 'planned'),
      workout('2026-10-22', 'planned'),
      workout('2026-10-19', 'missed'),
      workout('2026-10-23', 'cancelled'),
    ],
  });
  assert.equal(days.length, 7);
  assert.deepEqual(days.map((day) => day.dayNumber), ['18', '19', '20', '21', '22', '23', '24']);
  assert.deepEqual(days.map((day) => day.state), ['done', 'missed', 'partial', 'planned', 'planned', 'rest', 'rest']);
  assert.deepEqual(days.map((day) => day.isToday), [false, false, false, true, false, false, false]);
});

test('a run without a plan fills its day (done), a day with nothing is a rest day', () => {
  const days = buildWeekStrip({ weekStart: WEEK_START, todayKey: TODAY, mileage: MILEAGE, workouts: [] });
  assert.equal(days[0].state, 'done');
  assert.equal(days[2].state, 'done');
  assert.equal(days[1].state, 'rest');
  assert.equal(days[4].state, 'rest');
});

test('a past planned day with no recorded status and no run reads as missed; an unreadable week gives no days', () => {
  const days = buildWeekStrip({ weekStart: WEEK_START, todayKey: TODAY, mileage: [], workouts: [workout('2026-10-19', null)] });
  assert.equal(days[1].state, 'missed');
  assert.deepEqual(buildWeekStrip({ weekStart: '', todayKey: TODAY, mileage: [], workouts: [] }), []);
});

test('the progress line compares with the same days of last week and never invents a total', () => {
  const progress = buildWeekProgress({ doneKm: 21, totalKm: 48, mileage: MILEAGE, todayKey: TODAY });
  assert.equal(progress.totalKm, 48);
  assert.equal(progress.percent, 44);
  // this week up to today 21 km, last week's same days 22 km
  assert.equal(progress.deltaKm, -1);
  assert.match(progress.volumeText, /21 of 48 km planned/);
  assert.match(progress.compareText, /1 km less than last week/);

  // The coach's weekly target says so: the athlete reads a target, not the sum of the planned workouts.
  const target = buildWeekProgress({ doneKm: 21, totalKm: 70, totalIsTarget: true, mileage: MILEAGE, todayKey: TODAY });
  assert.match(target.volumeText, /21 of 70 km target/);
  assert.match(buildWeekProgress({ doneKm: 72, totalKm: 70, totalIsTarget: true, mileage: [], todayKey: TODAY }).volumeText, /72 km · target 70/);

  const more = buildWeekProgress({ doneKm: 21, totalKm: 48, mileage: [point('2026-10-18', 21, 17)], todayKey: TODAY });
  assert.equal(more.deltaKm, 4);
  assert.match(more.compareText, /4 km more than last week/);

  const same = buildWeekProgress({ doneKm: 5, totalKm: null, mileage: [point('2026-10-18', 5, 5)], todayKey: TODAY });
  assert.equal(same.totalKm, null);
  assert.equal(same.percent, 0);
  assert.match(same.volumeText, /5 km this week/);
  assert.match(same.compareText, /Same as last week/);

  const noHistory = buildWeekProgress({ doneKm: 3, totalKm: 10, mileage: [point('2026-10-18', 3, 0)], todayKey: TODAY });
  assert.equal(noHistory.deltaKm, null);
  assert.equal(noHistory.compareText, '');
  assert.equal(buildWeekProgress({ doneKm: 60, totalKm: 48, mileage: [], todayKey: TODAY }).percent, 100);
});

test('the greeting follows the time of day, with or without a name, in Hebrew', () => {
  setLang('he');
  try {
    assert.equal(buildGreeting(new Date(2026, 9, 21, 7), 'נועה'), 'בוקר טוב, נועה');
    assert.equal(buildGreeting(new Date(2026, 9, 21, 13), 'נועה'), 'צהריים טובים, נועה');
    assert.equal(buildGreeting(new Date(2026, 9, 21, 19), ''), 'ערב טוב');
    assert.equal(buildGreeting(new Date(2026, 9, 21, 2), ''), 'לילה טוב');
  } finally {
    setLang('en');
  }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildAthleteGoalSummary,
  calendarMonthsAndDays,
  formatGoalCountdown,
} from './athlete-goal.ts';

test('countdown uses calendar months and days for a future goal', () => {
  assert.equal(formatGoalCountdown('2027-02-21', '2026-10-06'), '4 months 15 days remaining');
});

test('countdown formats exactly one month and multiple whole months', () => {
  assert.equal(formatGoalCountdown('2026-11-06', '2026-10-06'), '1 month remaining');
  assert.equal(formatGoalCountdown('2027-01-06', '2026-10-06'), '3 months remaining');
});

test('countdown formats days-only, exactly one day, and today', () => {
  assert.equal(formatGoalCountdown('2026-10-18', '2026-10-06'), '12 days remaining');
  assert.equal(formatGoalCountdown('2026-10-07', '2026-10-06'), '1 day remaining');
  assert.equal(formatGoalCountdown('2026-10-06', '2026-10-06'), 'Goal is today');
});

test('past goals use positive calendar duration without negative values', () => {
  assert.equal(formatGoalCountdown('2026-08-31', '2026-10-04'), 'Goal passed 1 month 4 days ago');
});

test('calendar arithmetic handles month-end, February, and leap-year February', () => {
  assert.deepEqual(calendarMonthsAndDays('2025-01-31', '2025-02-28'), { months: 1, days: 0 });
  assert.deepEqual(calendarMonthsAndDays('2025-02-28', '2025-03-31'), { months: 1, days: 3 });
  assert.deepEqual(calendarMonthsAndDays('2024-01-31', '2024-02-29'), { months: 1, days: 0 });
});

test('calendar arithmetic crosses December to January', () => {
  assert.deepEqual(calendarMonthsAndDays('2026-12-31', '2027-01-31'), { months: 1, days: 0 });
});

test('date-only target is parsed without a timezone day shift', () => {
  const summary = buildAthleteGoalSummary(
    { goalName: 'Marathon', goalDate: '2027-02-21', goalTargetTime: '02:30:00' },
    '2027-02-20',
  );
  assert.equal(summary.dateLabel, '21/02/2027');
  assert.equal(summary.countdownLabel, '1 day remaining');
});

test('summary supports Marathon and 10K goals with time and date', () => {
  const marathon = buildAthleteGoalSummary(
    { goalName: 'Marathon', goalDate: '2027-02-21', goalTargetTime: '02:30:00' },
    '2026-10-06',
  );
  const tenKm = buildAthleteGoalSummary(
    { goalName: '10K', goalDate: '2026-12-12', goalTargetTime: '35:00' },
    '2026-10-06',
  );
  assert.deepEqual(
    [marathon.name, marathon.targetTime, marathon.dateLabel],
    ['Marathon', '02:30:00', '21/02/2027'],
  );
  assert.deepEqual([tenKm.name, tenKm.targetTime, tenKm.dateLabel], ['10K', '35:00', '12/12/2026']);
});

test('summary omits target time when absent and handles a missing date', () => {
  const noTime = buildAthleteGoalSummary({ goalName: '10K', goalDate: '2026-12-12' }, '2026-10-06');
  const noDate = buildAthleteGoalSummary({ goalName: 'Trail race', goalTargetTime: '01:20:00' }, '2026-10-06');
  assert.equal(noTime.targetTime, '');
  assert.equal(noTime.countdownLabel, '2 months 6 days remaining');
  assert.equal(noDate.dateLabel, '');
  assert.equal(noDate.countdownLabel, 'Target date not set');
});

test('summary uses a neutral empty state when no goal is configured', () => {
  assert.deepEqual(
    buildAthleteGoalSummary({ goalDate: '2027-02-21' }, '2026-10-06'),
    { configured: false, name: '', targetTime: '', dateLabel: '', countdownLabel: 'No goal configured' },
  );
});

test('goal card stays above workout performance and supports long names on mobile', () => {
  const screen = readFileSync(new URL('../../screens/PlanningAthleteView.tsx', import.meta.url), 'utf8');
  const component = readFileSync(new URL('./AthleteGoalSummary.tsx', import.meta.url), 'utf8');
  // Profile tab: the goals and races section opens it (the goal summary, the timeline and the races are one card).
  const section = readFileSync(new URL('../coach/athlete-view/AthleteGoalsRacesSection.tsx', import.meta.url), 'utf8');
  assert.match(screen, /<AthleteProfilePanel/);
  assert.ok(section.indexOf('<HorizonCard') > 0 && section.indexOf('goals-timeline') > 0);
  assert.match(component, /break-words/);
  assert.match(component, /min-w-0/);
  assert.match(component, /sm:grid-cols/);
  assert.doesNotMatch(component, /overflow-x-auto|min-w-\[/);
  assert.match(screen, /WorkoutOverviewList/);
});

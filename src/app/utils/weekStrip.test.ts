import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeekStrip, normalizeWeekDayStatus, summarizeWeekStrip, WEEK_STRIP_STATUS_WORDS } from './weekStrip.ts';

const week = [
  { date: '2026-10-11', status: 'done' },
  { date: '2026-10-12', status: 'rest' },
  { date: '2026-10-13', status: 'missed' },
  { date: '2026-10-14', status: 'partial' },
  { date: '2026-10-15', status: 'unplanned_run' },
  { date: '2026-10-16', status: 'planned' },
  { date: '2026-10-17', status: 'planned' },
];

test('seven days, Sunday first, each with a spoken label', () => {
  const days = buildWeekStrip(week, '2026-10-15');
  assert.equal(days.length, 7);
  assert.deepEqual(days.map((day) => day.label), [
    'Sun: done (day)',
    'Mon: rest',
    'Tue: missed',
    'Wed: done (day)',
    'Thu: unplanned run',
    'Fri: planned',
    'Sat: planned',
  ]);
  assert.deepEqual(days.map((day) => day.initial).join(''), 'SMTWTFS');
  assert.deepEqual(days.filter((day) => day.isToday).map((day) => day.date), ['2026-10-15']);
});

test('days arrive in any order; bad or repeated dates are dropped; unknown statuses read as rest', () => {
  const days = buildWeekStrip([
    { date: '2026-10-13', status: 'MISSED' },
    { date: '2026-10-11', status: ' done ' },
    { date: '2026-10-11', status: 'missed' },
    { date: 'not a date', status: 'done' },
    { date: '2026-10-12T00:00:00', status: 'something_new' },
  ]);
  assert.deepEqual(days.map((day) => `${day.date}:${day.status}`), ['2026-10-11:done', '2026-10-12:rest', '2026-10-13:missed']);
  assert.equal(days[1].label, 'Mon: rest');
  assert.equal(days.some((day) => day.isToday), false);
});

test('no days from an older backend: an empty strip', () => {
  assert.deepEqual(buildWeekStrip(null), []);
  assert.deepEqual(buildWeekStrip(undefined), []);
  assert.deepEqual(buildWeekStrip([]), []);
});

test('statuses normalise to the six shapes', () => {
  assert.equal(normalizeWeekDayStatus('Unplanned_Run'), 'unplanned_run');
  assert.equal(normalizeWeekDayStatus(null), 'rest');
  assert.equal(normalizeWeekDayStatus('partial'), 'done');
  assert.equal(normalizeWeekDayStatus('completed'), 'rest');
  assert.deepEqual(Object.keys(WEEK_STRIP_STATUS_WORDS), ['done', 'missed', 'planned', 'unplanned_run', 'rest']);
});

test('the week in one line leaves rest days out', () => {
  assert.equal(summarizeWeekStrip(buildWeekStrip(week)), '2 done · 1 missed · 2 planned · 1 unplanned run');
  assert.equal(summarizeWeekStrip([{ status: 'rest' }]), '');
});

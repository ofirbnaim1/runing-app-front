import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeasonPlan, SeasonWeek } from '../api/planning-contracts';
import { applyWeekEdit, arcBars, parseKm, peakToSave, seasonPosition, shiftWeek, toSaveRequest, weekSessions } from './seasonPlan.ts';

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
  blocks: [{ phase: 'build', weeks: weeks.length, keySession: 'tempo_t', secondSession: 'intervals_progression', longRun: 'progressive_finish' }],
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

test('the peak is the weekly target: a save never carries it, and only a new valid value is written', () => {
  const season = { ...plan([week(1, '2026-11-01')]), peakWeeklyKm: 120 };
  assert.equal('peakWeeklyKm' in toSaveRequest(season), false);
  assert.equal(peakToSave('110', 120), 110);
  assert.equal(peakToSave('120', 120), null);
  assert.equal(peakToSave('', 120), null);
  assert.equal(peakToSave('0', 120), null);
  assert.equal(peakToSave('301', 120), null);
});

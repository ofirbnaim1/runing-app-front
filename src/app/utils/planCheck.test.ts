import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPlanWeek, planCheckStatus, type PlanCheckAthlete, type PlanCheckInput, type PlanCheckWorkout } from './planCheck.ts';

// The 12 golden scenarios of the spec: each one's answer is fixed, so a change that moves it fails here first.
// Week of Sunday 1.11.2026: 1 Sun, 3 Tue, 4 Wed, 5 Thu, 6 Fri, 7 Sat.

// VDOT 45 pace set (seconds per km): E 5:30, M 4:50, T 4:30, I 4:13, R 4:00.
const athlete = (over: Partial<PlanCheckAthlete> = {}): PlanCheckAthlete => ({
  name: 'דנה',
  paces: { E: 330, M: 290, T: 270, I: 253, R: 240 },
  maxHr: 190,
  recentWeeksKm: [50, 49, 48],
  lastLongKm: 15,
  hasHistory: true,
  usesGarmin: false,
  awayDays: [],
  races: [],
  painDates: [],
  painFreeRunDates: [],
  ...over,
});

const easy = (date: string, km: number): PlanCheckWorkout => ({ date, km, minutes: km * 6, kind: 'easy' });
const long = (date: string, km: number): PlanCheckWorkout => ({ date, km, minutes: km * 6, kind: 'long' });
const quality = (date: string, km: number, fastKm: number, anchor: 'T' | 'I' = 'T', pace?: number): PlanCheckWorkout => ({
  date, km, minutes: km * 5.5, kind: 'quality', segments: [{ km: fastKm, anchor, paceSecondsPerKm: pace ?? (anchor === 'T' ? 270 : 253) }],
});

// A 53 km build week: two quality sessions, a 16 km long run.
const buildWeek = (): PlanCheckWorkout[] => [
  easy('2026-11-01', 7), quality('2026-11-03', 10, 5), easy('2026-11-04', 7),
  quality('2026-11-05', 9, 4, 'I'), easy('2026-11-06', 4), long('2026-11-07', 16),
];

const run = (over: Partial<PlanCheckInput>) => checkPlanWeek({ athlete: athlete(), weekStart: '2026-11-01', workouts: buildWeek(), now: '2026-10-30T09:00:00Z', ...over });
const rules = (over: Partial<PlanCheckInput>) => [...new Set(run(over).map((finding) => `${finding.rule}:${finding.severity}`))].sort();

test('1 · a 50 km athlete in a 53 km build week is clean', () => {
  assert.deepEqual(rules({}), []);
  assert.equal(planCheckStatus(run({})), 'ok');
});

test('2 · a new athlete without history given 40 km', () => {
  const workouts = [easy('2026-11-01', 10), easy('2026-11-03', 10), easy('2026-11-05', 10), long('2026-11-07', 10)];
  assert.deepEqual(rules({ athlete: athlete({ hasHistory: false, recentWeeksKm: [], lastLongKm: null }), workouts }), ['N1:high']);
});

test('3 · a sharp jump: 30 km average to 42 km', () => {
  const workouts = [easy('2026-11-01', 8), quality('2026-11-03', 9, 3), easy('2026-11-04', 8), easy('2026-11-05', 5), long('2026-11-07', 12)];
  const findings = run({ athlete: athlete({ recentWeeksKm: [30, 30, 30], lastLongKm: 11 }), workouts });
  assert.deepEqual(findings.map((finding) => `${finding.rule}:${finding.severity}`), ['V2:high']);
  assert.match(findings[0].text, /\+40%/);
});

test('4 · three quality sessions in a 35 km week (Tue, Wed, Fri)', () => {
  const workouts = [easy('2026-11-01', 6), quality('2026-11-03', 7, 2), quality('2026-11-04', 7, 2), quality('2026-11-06', 7, 2), long('2026-11-07', 8)];
  assert.deepEqual(rules({ athlete: athlete({ recentWeeksKm: [35, 35, 35], lastLongKm: 9 }), workouts }), ['Q1:high', 'Q2:warn']);
});

test('5 · an I pace of 3:55 for a VDOT 45 athlete (4:13)', () => {
  const workouts = buildWeek().map((workout) => (workout.date === '2026-11-05' ? quality('2026-11-05', 9, 4, 'I', 235) : workout));
  const findings = run({ workouts });
  assert.deepEqual(findings.map((finding) => `${finding.rule}:${finding.severity}`), ['P1:high']);
  assert.match(findings[0].text, /3:55 במקום 4:13/);
});

test('6 · the week before a marathon at 70% of the peak, a short Tuesday quality: clean', () => {
  const workouts = [easy('2026-11-01', 8), quality('2026-11-03', 8, 3), easy('2026-11-04', 8), easy('2026-11-05', 6), long('2026-11-07', 13)];
  const input = { athlete: athlete({ recentWeeksKm: [60, 62, 58], lastLongKm: 20, races: [{ date: '2026-11-13', km: 42.2 }] }), workouts };
  assert.deepEqual(rules(input), []);
});

test('7 · intervals two days before a 10K (race Saturday, 6×800 Thursday)', () => {
  const workouts: PlanCheckWorkout[] = [
    easy('2026-11-01', 7), quality('2026-11-03', 10, 5), easy('2026-11-04', 7), quality('2026-11-05', 9, 4.8, 'I'), easy('2026-11-06', 4),
    { date: '2026-11-07', km: 10, minutes: 45, kind: 'race' },
  ];
  assert.deepEqual(rules({ athlete: athlete({ races: [{ date: '2026-11-07', km: 10 }] }), workouts }), ['M1:high']);
});

test('8 · a tempo four days after a half marathon', () => {
  const workouts = [quality('2026-11-01', 7, 3), easy('2026-11-03', 10), easy('2026-11-04', 7), quality('2026-11-05', 9, 4, 'I'), easy('2026-11-06', 4), long('2026-11-07', 16)];
  assert.deepEqual(rules({ athlete: athlete({ races: [{ date: '2026-10-28', km: 21.1 }] }), workouts }), ['M2:warn']);
});

test('9 · knee pain on Sunday, intervals on Tuesday', () => {
  assert.deepEqual(rules({ athlete: athlete({ painDates: ['2026-11-01'] }) }), ['H1:high']);
});

test('10 · pain that passed: two pain-free runs, then quality: clean', () => {
  assert.deepEqual(rules({ athlete: athlete({ painDates: ['2026-10-25'], painFreeRunDates: ['2026-10-27', '2026-10-29'] }) }), []);
});

test('11 · a long run on a Saturday marked "לא אהיה זמין"', () => {
  assert.deepEqual(rules({ athlete: athlete({ awayDays: ['2026-11-07'] }) }), ['A1:high']);
});

test('12 · a Garmin workout tomorrow that is still a draft', () => {
  const workouts = buildWeek().map((workout) => ({ ...workout, sentToWatch: workout.date !== '2026-11-03' }));
  const findings = run({ athlete: athlete({ usesGarmin: true }), workouts, now: '2026-11-02T10:00:00Z' });
  assert.deepEqual(findings.map((finding) => `${finding.rule}:${finding.severity}`), ['T1:warn']);
  assert.equal(findings[0].date, '2026-11-03');
});

test('nothing blocks: a rule the coach marked intentional for the week drops out', () => {
  const input = { athlete: athlete({ awayDays: ['2026-11-07'] }) };
  assert.equal(planCheckStatus(run(input)), 'high');
  assert.deepEqual(run({ ...input, intentional: ['A1'] }), []);
});

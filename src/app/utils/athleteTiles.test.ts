import assert from 'node:assert/strict';
import test from 'node:test';
import type { CoachRosterAthlete } from '../api/planning-contracts';
import {
  buildRing,
  buildTrend,
  doneLabel,
  groupTiles,
  lastRunLabel,
  paceLabel,
  pausedLabel,
  raceLabel,
  tileSection,
  toStatusDraft,
  validateStatusDraft,
} from './athleteTiles.ts';
import { buildRosterRows } from './coachGlass.ts';

// The week is Sun 2026-10-11 .. Sat 2026-10-17.
const WEEK = '2026-10-11';
const WED = '2026-10-14';

function row(stats: Partial<CoachRosterAthlete> & { athleteId?: string; name?: string } = {}) {
  const athleteId = stats.athleteId ?? 'a1';
  return buildRosterRows([{ athleteId, displayName: stats.name ?? 'Dana' }], [{ athleteId, ...stats }])[0];
}

const ring = (stats: Partial<CoachRosterAthlete>, asOfDate = WED) => buildRing(row(stats), { weekStart: WEEK, asOfDate, todayIso: asOfDate });

test('ring: on track against the plan to date, behind by more than 10% is amber', () => {
  const onTrack = ring({ weekDistanceKm: 9.5, weekTargetKm: 40, plannedWeekKm: 40, plannedToDateKm: 10 });
  assert.equal(onTrack.tone, 'track');
  assert.equal(onTrack.expected, 0.25);
  assert.equal(onTrack.valueText, '9.5');
  assert.equal(onTrack.targetText, '/ 40 km');

  const behind = ring({ weekDistanceKm: 8.9, weekTargetKm: 40, plannedWeekKm: 40, plannedToDateKm: 10 });
  assert.equal(behind.tone, 'behind');
});

test('ring: no plan falls back to the share of days; Sunday / Monday never alarm', () => {
  const early = ring({ weekDistanceKm: 0, weekTargetKm: 40 }, '2026-10-12');
  assert.equal(early.tone, 'early');
  assert.ok(Math.abs((early.expected ?? 0) - 2 / 7) < 1e-9);
  assert.equal(ring({ weekDistanceKm: 0, weekTargetKm: 40 }, '2026-10-13').tone, 'behind');
});

test('ring: over the target shows the full arc and "+9%"', () => {
  const over = ring({ weekDistanceKm: 43.6, weekTargetKm: 40, plannedWeekKm: 40, plannedToDateKm: 40 });
  assert.equal(over.progress, 1);
  assert.equal(over.overText, '+9%');
  assert.equal(over.tone, 'track');
});

test('ring: no target is dashed, a paused athlete and a taper week never alarm', () => {
  assert.equal(ring({ weekDistanceKm: 5 }).tone, 'none');
  assert.equal(ring({ weekDistanceKm: 5 }).targetText, 'No target');
  assert.equal(ring({ weekDistanceKm: 0, weekTargetKm: 40, coachStatus: 'injured' }).tone, 'paused');
  assert.equal(ring({ weekDistanceKm: 2, weekTargetKm: 40, plannedWeekKm: 40, plannedToDateKm: 20, nextRace: { title: '10K', date: '2026-10-17' } }).tone, 'taper');
});

test('ring: minutes target for beginners and run-walk', () => {
  const minutes = ring({ weekDistanceKm: 8, weekDurationMinutes: 60, targetUnit: 'minutes', weeklyTargetMinutes: 150, plannedWeekMinutes: 150, plannedToDateMinutes: 60 });
  assert.equal(minutes.unit, 'minutes');
  assert.equal(minutes.valueText, '60m');
  assert.equal(minutes.targetText, '/ 150m');
  assert.equal(minutes.progress, 0.4);
  assert.equal(minutes.tone, 'track');
  assert.equal(minutes.fractionText, '60 / 150m');
});

// 2026-12-09: the roster showed "ק"מ 15 / 11" — the Hebrew line flipped "11 / 15" and the coach read 15 out of 11.
test('ring: Hebrew keeps "done / target" in reading order (LTR isolated)', async () => {
  const { setLang } = await import('../i18n/i18n.ts');
  setLang('he');
  try {
    const km = ring({ weekDistanceKm: 11, weekTargetKm: 15, plannedWeekKm: 15, plannedToDateKm: 8 });
    assert.equal(km.fractionText, '⁦11 / 15⁩ ק"מ');
    assert.equal(km.targetText, '⁦/ 15⁩ ק"מ');
    const minutes = ring({ weekDistanceKm: 8, weekDurationMinutes: 60, targetUnit: 'minutes', weeklyTargetMinutes: 150, plannedWeekMinutes: 150, plannedToDateMinutes: 60 });
    assert.equal(minutes.fractionText, '⁦60 / 150m⁩');
  } finally {
    setLang('en');
  }
});

test('labels: done, pace, last run, race and paused', () => {
  assert.equal(doneLabel(row({ doneCount: 4, dueCount: 5 })), 'Done 4/5');
  assert.equal(doneLabel(row({ doneCount: 0, dueCount: 0 })), 'Done —');
  assert.equal(paceLabel(row({ weekCompliance: 0.82 })), 'Pace in range 82%');
  assert.equal(paceLabel(row({})), 'Pace in range —');
  assert.deepEqual(lastRunLabel('2026-10-11', WED), { text: 'Last run 3 days ago', stale: false });
  assert.equal(lastRunLabel('2026-10-09', WED).stale, true);
  assert.equal(lastRunLabel(null, WED).text, 'No runs yet');
  assert.equal(raceLabel({ title: '10K', date: '2026-10-17' }, WED), '10K in 3 days');
  assert.equal(raceLabel({ title: '10K', date: '2026-10-15' }, WED), '10K tomorrow');
  assert.equal(raceLabel({ title: '10K', date: '2026-10-01' }, WED), null);
  assert.equal(pausedLabel(row({ coachStatus: 'injured', coachStatusUntil: '2026-11-03' }).tile), 'Injured until 3.11');
});

test('trend: this week to date against last week at the same weekday, 4 bars plus this week', () => {
  const trend = buildTrend(row({
    weekDistanceKm: 12.4,
    prevWeekToDateKm: 8.2,
    recentWeeks: [
      { weekStart: '2026-09-13', distanceKm: 30, durationMinutes: 180 },
      { weekStart: '2026-09-20', distanceKm: 32, durationMinutes: 190 },
      { weekStart: '2026-09-27', distanceKm: 0, durationMinutes: 0 },
      { weekStart: '2026-10-04', distanceKm: 35, durationMinutes: 200 },
    ],
  }), WEEK);
  assert.equal(trend.delta, 4.2);
  assert.equal(trend.text, '4.2 km more than last week at this point');
  assert.deepEqual(trend.bars.map((bar) => bar.value), [30, 32, 0, 35, 12.4]);
  assert.equal(trend.bars.at(-1)?.current, true);
});

test('sections: paused, then attention, no data, on track; empty sections dropped', () => {
  const rows = [
    row({ athleteId: 'p', name: 'P', coachStatus: 'away', flags: ['pain_reported'] }),
    row({ athleteId: 'a', name: 'A', flags: ['missed_workouts'], lastRunDate: '2026-10-10' }),
    row({ athleteId: 'n', name: 'N' }),
    row({ athleteId: 'o', name: 'O', lastRunDate: '2026-10-13', weekDistanceKm: 10 }),
  ];
  assert.deepEqual(rows.map(tileSection), ['paused', 'attention', 'noData', 'onTrack']);
  assert.deepEqual(groupTiles(rows).map((group) => group.section), ['attention', 'onTrack', 'paused', 'noData']);
});

test('status draft: an athlete away status is not the coach one; minutes are validated', () => {
  assert.equal(toStatusDraft(row({ coachStatus: 'away', coachStatusSource: 'athlete' }).tile).status, '');
  const draft = toStatusDraft(row({ coachStatus: 'sick', coachStatusSource: 'coach', coachStatusUntil: '2026-10-20' }).tile);
  assert.deepEqual(draft, { status: 'sick', until: '2026-10-20', unit: 'km', minutes: '' });
  assert.equal(validateStatusDraft({ ...draft, unit: 'minutes', minutes: '' }, WED).ok, false);
  assert.equal(validateStatusDraft({ ...draft, until: '2026-10-01' }, WED).ok, false);
  assert.deepEqual(validateStatusDraft({ ...draft, unit: 'minutes', minutes: '150' }, WED), {
    ok: true,
    body: { coachStatus: 'sick', coachStatusUntil: '2026-10-20', targetUnit: 'minutes', weeklyTargetMinutes: 150 },
  });
});

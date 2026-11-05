import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildInboxRows, formatRaceDay, withoutRace } from './coachInbox.ts';

// 2026-11-05: the card showed one race and "+2 more", and only the soonest race could be reached. Each race now has
// its own row, so a later one is approved while the first waits.
const race = (eventId: string, date: string) => ({ eventId, title: `Race ${eventId}`, date, distanceKm: 21.1, goalTime: '1:45:00' });
const athlete = (races: ReturnType<typeof race>[], extra: { reason: string; occurredAt: null; detail: null; handled: boolean }[] = []) => ({
  athleteId: 'a1',
  displayName: 'Dana',
  reasons: ['race_to_approve', ...extra.map((item) => item.reason)],
  attentionItems: [{ reason: 'race_to_approve', occurredAt: null, detail: 'old line +1 more', handled: false, races }, ...extra],
});
const raceRowOf = (list: ReturnType<typeof athlete>[]) => buildInboxRows(list).find((row) => row.reason === 'race_to_approve');

test('every pending race reaches the row, and the label counts them', () => {
  const row = raceRowOf([athlete([race('r1', '2026-12-04'), race('r2', '2027-01-08')])]);
  assert.deepEqual(row?.races.map((item) => item.eventId), ['r1', 'r2']);
  assert.match(row?.label ?? '', /2/);
});

test('approving the second race leaves the first waiting, with its own line', () => {
  const left = withoutRace([athlete([race('r1', '2026-12-04'), race('r2', '2027-01-08')])], 'a1', 'r2');
  const row = raceRowOf(left);
  assert.deepEqual(row?.races.map((item) => item.eventId), ['r1']);
  assert.equal(row?.detail, `Race r1 · ${formatRaceDay('2026-12-04')}`);
});

test('the last race closes the reason, and the athlete only when nothing else waits', () => {
  assert.deepEqual(withoutRace([athlete([race('r1', '2026-12-04')])], 'a1', 'r1'), []);
  const other = { reason: 'no_upcoming_plan', occurredAt: null, detail: null, handled: false };
  const left = withoutRace([athlete([race('r1', '2026-12-04')], [other])], 'a1', 'r1');
  assert.deepEqual(left[0].reasons, ['no_upcoming_plan']);
  assert.equal(raceRowOf(left), undefined);
});

test('an older backend without races keeps the old line and link', () => {
  const row = buildInboxRows([{ athleteId: 'a1', displayName: 'Dana', reasons: ['race_to_approve'], attentionItems: [{ reason: 'race_to_approve', occurredAt: null, detail: 'Tiberias, Fri 8 Jan', handled: false }] }])[0];
  assert.deepEqual(row.races, []);
  assert.match(row.link.to, /focus=race/);
});

test('several waiting races never open one by themselves on the athlete page', () => {
  const section = readFileSync('src/app/components/coach/athlete-view/AthleteGoalsRacesSection.tsx', 'utf8');
  assert.match(section, /pendingRaces\.length === 1 \? pendingRaces\[0\] : null/);
});

test('a race waiting for approval closes with "not now": it keeps waiting, nothing is cancelled', () => {
  const dialog = readFileSync('src/app/components/calendar-events/CalendarEventDialog.tsx', 'utf8');
  assert.match(dialog, /suggested \? t\('Not now'\) : t\('Cancel'\)/);
});

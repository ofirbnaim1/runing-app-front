import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { matchOriginals, matchRaceOriginals } from './proposal-origin.ts';
import type { AutofillSuggestion } from './week-autofill.ts';

const pace = { mode: 'pace' as const, paceSeconds: 335 };
const run = (date: string, km: number, kind: AutofillSuggestion['kind'] = 'easy', extra: Partial<AutofillSuggestion> = {}): AutofillSuggestion => ({
  id: `${date}-${kind}`, date, km, kind, slot: 'single', target: pace, locked: false, ...extra,
});

test('an untouched run is sent with the same values it is approved with', () => {
  const original = run('2026-10-19', 8);
  const [snapshot] = matchOriginals([run('2026-10-19', 8)], [original], 'normal');
  assert.equal(snapshot.kind, 'easy');
  assert.equal(snapshot.date, '2026-10-19');
  assert.equal(snapshot.distanceKm, 8);
  assert.equal(snapshot.mode, 'normal');
  assert.deepEqual(snapshot.target, pace);
});

test('an edited run keeps what the system proposed, not the edit', () => {
  const [snapshot] = matchOriginals([run('2026-10-19', 10, 'easy', { locked: true })], [run('2026-10-19', 8)]);
  assert.equal(snapshot.distanceKm, 8);
});

test('a run moved to another day finds the day it came from; a run the coach added has none', () => {
  const approved = [run('2026-10-20', 8, 'easy', { locked: true }), run('2026-10-22', 12, 'long')];
  const originals = [run('2026-10-19', 8)];
  const [moved, added] = matchOriginals(approved, originals);
  assert.equal(moved.date, '2026-10-19');
  assert.equal(added.kind, 'none');
});

test('a quality pick keeps its Library workout and the engine version, not the coach version', () => {
  const original = run('2026-10-21', 10, 'quality', { templateId: 't-1', code: 'INT · 6×800', name: '6×800' });
  const approved = { ...original, templateId: 't-2', custom: { name: 'mine', code: 'INT · 5×800', steps: [] } };
  const [snapshot] = matchOriginals([approved], [original]);
  assert.equal(snapshot.templateId, 't-1');
  assert.equal(snapshot.code, 'INT · 6×800');
  assert.equal(snapshot.distanceKm, undefined);
});

test('race-day runs pair by day and kind', () => {
  const race = { date: '2026-10-25', distanceKm: 10, kind: 'race' as const, slot: 'single' as const, name: 'מרוץ', code: 'RACE' };
  const [snapshot, none] = matchRaceOriginals([{ ...race, distanceKm: 10.5 }, { ...race, kind: 'warmup' }], [race]);
  assert.equal(snapshot.distanceKm, 10);
  assert.equal(none.kind, 'none');
});

test('every approve path sends the proposal (week, one day, race day, Library picks)', () => {
  const hook = readFileSync(new URL('./useWeekAutofill.ts', import.meta.url), 'utf8');
  assert.match(hook, /proposal: proposals\.get\(item\.athleteId\)\?\.get\(run\)/);
  assert.match(hook, /runs: plain\.map\(\(run\) => \(\{ \.\.\.toApplyRun\(run\), proposal: proposals\.get\(run\) \}\)\)/);
  assert.match(hook, /withRaceProposals\(athleteId, toRaceApplyRuns\(plan/);
  assert.match(hook, /\.\.\.\(proposal \? \{ proposal: proposal\.templateId === run\.templateId \? \{ \.\.\.proposal, templateId \} : proposal \} : \{\}\)/);
});

// Production, 2026-11-28 (Aviv): the tempo proposed for Monday was moved to Tuesday and was stored against
// Tuesday's proposed easy run.
test('a quality session moved to another day is compared with itself, not with the run of its new day', () => {
  const tempo = run('2026-11-30', 13, 'quality', { templateId: 'tmp-20', code: 'TMPO·20m@T' });
  const easy = run('2026-12-01', 10);
  const [snapshot] = matchOriginals([{ ...tempo, date: '2026-12-01' }], [easy, tempo]);
  assert.equal(snapshot.kind, 'quality');
  assert.equal(snapshot.templateId, 'tmp-20');
  assert.equal(snapshot.date, '2026-11-30');
});

test('a quality session moved and replaced is compared with the proposed session of its kind', () => {
  const tempo = run('2026-11-30', 13, 'quality', { templateId: 'tmp-20', code: 'TMPO·20m@T' });
  const long = run('2026-12-05', 26, 'long', { templateId: 'lng-26' });
  const easy = run('2026-12-01', 10);
  const [snapshot] = matchOriginals([run('2026-12-01', 14, 'quality', { templateId: 'int-5' })], [easy, long, tempo]);
  assert.equal(snapshot.templateId, 'tmp-20');
});

test('an easy run on a day that held a proposed quality session still pairs by its day', () => {
  const tempo = run('2026-11-30', 13, 'quality', { templateId: 'tmp-20' });
  const [snapshot] = matchOriginals([run('2026-11-30', 8)], [tempo]);
  assert.equal(snapshot.kind, 'quality');
});

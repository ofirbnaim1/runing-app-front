import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { ProposalBuildChange, ProposalBuildRun } from '../../../api/proposal-review.ts';
import { setLang } from '../../../i18n/i18n.ts';
import { approvedChanges, buildStateText, canRelease, changeLineDay, isWorking, undecidedChanges } from './build-run.ts';

// The automatic build of the suggestions the coach approved (2026-12-12): a row on Today under "לטיפול" while a run
// is open; the sheet shows every change with its live check; "לייצור" only after a decision on every built change.

setLang('he');

const change = (id: string, extra: Partial<ProposalBuildChange> = {}): ProposalBuildChange =>
  ({ id, title: id, summary: 's', tests: '', changed: [], unchangedCount: 0, watch: [], frontPr: 1, ...extra });

const run = (state: ProposalBuildRun['state'], changes: ProposalBuildChange[] = [], extra: Partial<ProposalBuildRun> = {}) =>
  ({ state, changes, suggestions: [{ key: 'k1', title: 'a', detail: '' }, { key: 'k2', title: 'b', detail: '' }, { key: 'k3', title: 'c', detail: '' }], releaseRequestedAt: null, ...extra });

test('"לייצור" waits for a decision on every built change; a change that was not built has nothing to decide', () => {
  const waiting = run('review', [change('c1', { decision: 'approved' }), change('c2'), change('c3', { notBuilt: 'שאלה' })]);
  assert.equal(undecidedChanges(waiting), 1);
  assert.equal(canRelease(waiting), false);
  const decided = run('review', [change('c1', { decision: 'approved' }), change('c2', { decision: 'rejected' }), change('c3', { notBuilt: 'שאלה' })]);
  assert.equal(canRelease(decided), true);
  assert.equal(approvedChanges(decided), 1);
  // Nothing built: nothing to release.
  assert.equal(canRelease(run('review', [change('c1', { notBuilt: 'שאלה' })])), false);
  assert.equal(canRelease(run('building', [])), false);
});

test('the state reads in one short line', () => {
  assert.equal(buildStateText(run('queued')), 'ממתין למחשב שלך');
  assert.equal(buildStateText(run('building')), 'בונה ובודק 3 הצעות');
  assert.equal(buildStateText(run('review', [change('c1'), change('c2')])), 'שני שינויים להחלטה');
  assert.equal(buildStateText(run('review', [change('c1', { decision: 'approved' })])), 'מוכן לייצור');
  assert.equal(buildStateText(run('review', [change('c1', { notBuilt: 'שאלה' })])), 'לא נבנה שינוי');
  assert.equal(buildStateText(run('releasing')), 'עולה לייצור');
  assert.equal(buildStateText(run('released')), 'נכנס לייצור');
  assert.equal(buildStateText(run('failed')), 'הבנייה נכשלה');
  assert.equal(buildStateText(run('failed', [], { releaseRequestedAt: '2026-12-12T10:00:00Z' })), 'העלייה לייצור נכשלה');
});

test('a day line of the live check splits into the day, before and after; each code apart from its km', () => {
  // Shown as one string it broke in RTL: "6" at one end of the code and "ק"מ" at the other (seen in the first screenshot).
  assert.deepEqual(changeLineDay('16.12: TMPO·3×(90s@10K+2m@HM) · 6 ק"מ ← TMPO·3×(2m@10K+2m@HM) · 6 ק"מ'), {
    day: '16.12',
    before: [{ code: 'TMPO·3×(90s@10K+2m@HM)', rest: '6 ק"מ' }],
    after: [{ code: 'TMPO·3×(2m@10K+2m@HM)', rest: '6 ק"מ' }],
  });
  // Two runs on a day, and a day with nothing before.
  assert.deepEqual(changeLineDay('5.1: אין ← EASY·8K · 8 ק"מ + INTV·6×1K@I · 12 ק"מ'), {
    day: '5.1',
    before: [{ code: '', rest: 'אין' }],
    after: [{ code: 'EASY·8K', rest: '8 ק"מ' }, { code: 'INTV·6×1K@I', rest: '12 ק"מ' }],
  });
  // The volume line and an error are shown as written.
  assert.equal(changeLineDay('נפח 55 ← 60 ק"מ'), null);
  assert.equal(changeLineDay('שגיאה: boom'), null);
});

test('the screen asks again by itself only while the computer works', () => {
  assert.deepEqual((['queued', 'building', 'review', 'releasing', 'released', 'failed'] as const).map((state) => isWorking({ state })), [true, true, false, true, false, false]);
  assert.equal(isWorking(null), false);
});

test('Today shows the run inside "לטיפול", after the notes report', () => {
  const hub = readFileSync('src/app/screens/PlanningDashboard.tsx', 'utf8');
  assert.match(hub, /<ProposalNotesReportLead \/><ProposalBuildRunLead \/>/);
  const api = readFileSync('src/app/api/proposal-review.ts', 'utf8');
  assert.match(api, /apiClient\.get<ProposalBuildResponse>\('\/api\/coach\/proposal-review\/build'\)/);
  assert.match(api, /`\/api\/coach\/proposal-review\/build\/changes\/\$\{encodeURIComponent\(id\)\}`/);
  assert.match(api, /apiClient\.post<ProposalBuildResponse>\('\/api\/coach\/proposal-review\/build\/release'\)/);
  assert.match(api, /apiClient\.post<ProposalBuildResponse>\('\/api\/coach\/proposal-review\/build\/retry'\)/);
  assert.match(api, /apiClient\.put<ProposalBuildResponse>\('\/api\/coach\/proposal-review\/build\/handled'\)/);
  const sheet = readFileSync('src/app/components/coach/proposal-review/ProposalBuildRun.tsx', 'utf8');
  // The row shows only while the run is open; the whole row opens it.
  assert.match(sheet, /if \(!run \|\| \(!state\?\.open && !open\)\) return null;/);
  // The release button is disabled until every built change is decided; the same decision button again undoes it.
  assert.match(sheet, /disabled=\{busy \|\| !canRelease\(run\)\}/);
  assert.match(sheet, /decideBuildChange\(id, current === next \? null : next\)/);
});

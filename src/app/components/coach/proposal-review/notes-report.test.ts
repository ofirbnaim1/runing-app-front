import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isolateLatin, notesByAthlete, reportTimeText, undecidedCount } from './notes-report.ts';

// Claude's daily reading of the coach's debrief notes (2026-12-11): a row on Today under "לטיפול" while it waits,
// the report in a sheet, "סימון כטופל" closes it; the proposal review screen opens the latest one at any time.

const FSI = '⁨';
const PDI = '⁩';

test('Latin runs in Hebrew text are isolated, punctuation and Hebrew stay outside', () => {
  assert.equal(isolateLatin('הוצע LONG·24K, שובץ LONG·20K.'), `הוצע ${FSI}LONG·24K${PDI}, שובץ ${FSI}LONG·20K${PDI}.`);
  assert.equal(isolateLatin('שיבצתי PROG·11K[3]:6K@M›4K@T במקום'), `שיבצתי ${FSI}PROG·11K[3]:6K@M›4K@T${PDI} במקום`);
  // A code with spaces inside keeps one isolate, so "FRTK · 5×2K" cannot flip.
  assert.equal(isolateLatin('הוצע FRTK · 5×2K ולא'), `הוצע ${FSI}FRTK · 5×2K${PDI} ולא`);
  // A bracket that closes after Hebrew stays outside the isolate; a balanced one stays inside.
  assert.equal(isolateLatin('שובץ TMPO·7K@M›16K@M-5s (~30.3 ק"מ) ב-11.12'), `שובץ ${FSI}TMPO·7K@M›16K@M-5s${PDI} (~30.3 ק"מ) ב-11.12`);
  assert.equal(isolateLatin('הוצע INTV·5×(1.5K+90s) לה'), `הוצע ${FSI}INTV·5×(1.5K+90s)${PDI} לה`);
  // Plain numbers are not touched.
  assert.equal(isolateLatin('טמפו של 20 דקות'), 'טמפו של 20 דקות');
});

test('notes are grouped by athlete in report order', () => {
  const note = (athleteId: string, athleteName: string, itemKey: string) =>
    ({ athleteId, athleteName, weekStart: '2026-12-06', itemKey, session: '', text: 'x', reading: '' });
  const groups = notesByAthlete([note('a', 'אביב', '1'), note('b', 'חן', '2'), note('a', 'אביב', '3')]);
  assert.deepEqual(groups.map((group) => [group.name, group.notes.map((item) => item.itemKey)]), [['אביב', ['1', '3']], ['חן', ['2']]]);
});

test('undecided suggestions are counted', () => {
  assert.equal(undecidedCount({ suggestions: [
    { id: 's1', title: 'a', detail: '', decision: 'approved' },
    { id: 's2', title: 'b', detail: '', decision: null },
    { id: 's3', title: 'c', detail: '' },
  ] }), 2);
});

test('report time reads day.month · hh:mm', () => {
  assert.match(reportTimeText('2026-12-11T04:03:00Z'), /^\d{1,2}\.12 · \d{2}:03$/);
  assert.equal(reportTimeText('bad'), '');
});

test('Today shows the report inside "לטיפול"; the review screen keeps it reachable', () => {
  const hub = readFileSync('src/app/screens/PlanningDashboard.tsx', 'utf8');
  assert.match(hub, /lead=\{<><WeekProposalCard \/><ProposalNotesReportLead \/>/);
  const review = readFileSync('src/app/screens/ProposalReview.tsx', 'utf8');
  assert.match(review, /actions=\{<ProposalNotesReportButton \/>\}/);
  const api = readFileSync('src/app/api/proposal-review.ts', 'utf8');
  assert.match(api, /apiClient\.get<ProposalNotesReportResponse>\('\/api\/coach\/proposal-review\/notes-report'\)/);
  assert.match(api, /apiClient\.put<ProposalNotesReportResponse>\('\/api\/coach\/proposal-review\/notes-report\/handled'\)/);
  const sheet = readFileSync('src/app/components/coach/proposal-review/ProposalNotesReport.tsx', 'utf8');
  // The row shows only while the report waits; the whole row opens it.
  assert.match(sheet, /if \(!report \|\| \(!state\?\.open && !open\)\) return null;/);
  assert.match(sheet, /\{state\?\.open \? \(\s*<button type="button" className="g-cm-lead-row/);
  // Every suggestion: "אישור" / "דחייה"; the same button again undoes it.
  assert.match(sheet, /decideNotesSuggestion\(id, current === next \? null : next\)/);
  assert.match(api, /`\/api\/coach\/proposal-review\/notes-report\/suggestions\/\$\{encodeURIComponent\(id\)\}`/);
  assert.match(sheet, /className="g-cm-lead-row[^"]*" onClick=\{\(\) => setOpen\(true\)\}/);
});

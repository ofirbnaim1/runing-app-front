import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { describeImportedRuns, formatImportedRange, summarizeImportedRuns } from './importedRuns.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// Reported 2026-12-15: the coach got "past runs imported", opened the athlete and could not tell which runs were added.
const runs = [
  { date: '2026-10-14T06:00:00Z', historyImportId: 'imp-a' },
  { date: '2026-09-14', historyImportId: 'imp-a' },
  { date: '2026-09-20', historyImportId: 'imp-b' },
  { date: '2026-12-01', historyImportId: null },
  { date: '2026-12-02' },
];

test('the imported runs: how many and their first and last day', () => {
  assert.deepEqual(summarizeImportedRuns(runs), { count: 3, from: '2026-09-14', to: '2026-10-14' });
  assert.deepEqual(summarizeImportedRuns(runs, 'imp-a'), { count: 2, from: '2026-09-14', to: '2026-10-14' });
  assert.equal(summarizeImportedRuns(runs, 'imp-gone'), null);
  assert.equal(summarizeImportedRuns([{ date: '2026-12-01' }]), null);
});

test('the range and the count line', () => {
  assert.equal(formatImportedRange({ from: '2026-09-14', to: '2026-10-14' }), '14.9–14.10');
  assert.equal(formatImportedRange({ from: '2026-09-14', to: '2026-09-14' }), '14.9');
  assert.equal(describeImportedRuns({ count: 39 }), '{count} runs were imported'.replace('{count}', '39'));
  assert.equal(describeImportedRuns({ count: 1 }), 'One run was imported');
});

test('an imported run carries one tag, "imported", instead of "unplanned"', () => {
  const weeks = read('../components/coach/athlete-view/AthleteHistoryWeeks.tsx');
  assert.match(weeks, /if \(row\.origin === 'garmin'\) return \{ label: row\.historyImportId \? t\('Imported'\) : t\('Unplanned'\), tone: 'neutral' \};/);
  assert.match(weeks, /showImported \? \[\.\.\.HISTORY_FILTERS, IMPORTED_FILTER\]/);
});

test('the athlete page opens on the imported runs and the last import shows their days', () => {
  const view = read('../screens/PlanningAthleteView.tsx');
  assert.match(view, /searchParams\.get\('focus'\) === 'imported'/);
  assert.match(view, /showImported=\{Boolean\(importedSummary\)\}/);
  assert.match(view, /data-testid="imported-runs-summary"/);
  assert.match(view, /importedRuns=\{overviewRows\}/);
  assert.match(view, /historyImportId: assignment \? null : workout\.historyImportId/);
  assert.match(read('../components/coach/athlete-view/HistoryImportDialog.tsx'), /data-testid="history-import-last-range"/);
});

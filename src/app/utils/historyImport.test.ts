import assert from 'node:assert/strict';
import test from 'node:test';
import { t } from '../i18n/i18n.ts';
import { setLang } from '../i18n/i18n.ts';
import { readFileSync } from 'node:fs';
import {
  countHistoryImportOutcomes,
  formatImportDay,
  historyImportNotBefore,
  isPastRunsCardShown,
  looksLikeAnotherAthlete,
  newHistoryImportId,
  pastRunsStep,
} from './historyImport.ts';

test('outcomes are counted per kind', () => {
  const counts = countHistoryImportOutcomes([{ outcome: 'added' }, { outcome: 'added' }, { outcome: 'duplicate' }, { outcome: 'too_old' }]);
  assert.deepEqual(counts, { added: 2, duplicate: 1, not_run: 0, too_old: 1, invalid: 0 });
});

test('the client window is three months and two days back', () => {
  assert.equal(historyImportNotBefore(new Date('2026-12-12T09:00:00Z')).toISOString().slice(0, 10), '2026-09-10');
});

test('a file with no run the app knows is flagged only when the app has runs to compare with', () => {
  assert.equal(looksLikeAnotherAthlete({ added: 20, duplicate: 0, not_run: 0, too_old: 0, invalid: 0 }, 14), true);
  assert.equal(looksLikeAnotherAthlete({ added: 20, duplicate: 3, not_run: 0, too_old: 0, invalid: 0 }, 14), false);
  // A brand-new athlete: nothing in the app yet, so nothing to compare.
  assert.equal(looksLikeAnotherAthlete({ added: 20, duplicate: 0, not_run: 0, too_old: 0, invalid: 0 }, 0), false);
});

test('the import id is what the server accepts', () => {
  assert.match(newHistoryImportId(), /^[a-z0-9-]{8,64}$/);
});

test('the athlete screen moves from asking, to the file, to done', () => {
  assert.equal(pastRunsStep(null), 'ask');
  assert.equal(pastRunsStep({ requestedAt: null, importedAt: null }), 'ask');
  // "I already have the file" skips the wait without a mark.
  assert.equal(pastRunsStep({ requestedAt: null }, true), 'upload');
  assert.equal(pastRunsStep({ requestedAt: '2026-12-10T08:00:00Z' }), 'upload');
  assert.equal(pastRunsStep({ requestedAt: '2026-12-10T08:00:00Z', importedAt: '2026-12-12T08:00:00Z' }), 'done');
  // The coach imported for an athlete who never asked.
  assert.equal(pastRunsStep({ importedAt: '2026-12-12T08:00:00Z' }), 'done');
});

test('the Home card needs the athlete side open, a connected watch, and no import yet', () => {
  assert.equal(isPastRunsCardShown(null), false);
  assert.equal(isPastRunsCardShown({ available: false, connected: true }), false);
  assert.equal(isPastRunsCardShown({ available: true, connected: false }), false);
  assert.equal(isPastRunsCardShown({ available: true, connected: true }), true);
  assert.equal(isPastRunsCardShown({ available: true, connected: true, importedAt: '2026-12-12T08:00:00Z' }), false);
});

test('the import day reads day/month/year, and nothing for a bad time', () => {
  assert.equal(formatImportDay('2026-12-12T09:00:00Z'), '12/12/2026');
  assert.equal(formatImportDay('nope'), '');
  assert.equal(formatImportDay(null), '');
});

test('the athlete side is on Home, on Me and on its own route, and the Home card is one button', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('../screens/Home.tsx'), /<PastRunsHomeCard className="order-4" enabled=\{isAthlete\} \/>/);
  // Reported 2026-12-17: the row on Me stayed after the import; it now goes with the Home card.
  assert.match(read('../screens/Me.tsx'), /\{isPastRunsCardShown\(pastRuns\) \? \(/);
  assert.doesNotMatch(read('../screens/Me.tsx'), /pastRuns\?\.available && pastRuns\.connected/);
  assert.match(read('../routes.tsx'), /path: PAST_RUNS_PATH,\s+element: <ProtectedRoute><PastRuns \/><\/ProtectedRoute>/);
  const card = read('../components/past-runs/PastRunsHomeCard.tsx');
  assert.match(card, /if \(!enabled \|\| !isPastRunsCardShown\(status\)\) return null;/);
  assert.match(card, /<button\s+type="button"\s+className=\{cn\('st-home g-milky', className\)\}/);
  // The screen sends a visitor the athlete side is not open for back Home.
  assert.match(read('../screens/PastRuns.tsx'), /if \(loaded && !status\?\.available\) return <Navigate to="\/" replace \/>;/);
  // The coach's page reloads the runs after an import or its undo.
  assert.match(read('../screens/PlanningAthleteView.tsx'), /onHistoryImported=\{\(\) => void loadWorkouts\(\)\}/);
});

test('every string of the athlete side and of the coach rows has Hebrew', () => {
  setLang('he');
  try {
    for (const key of [
      'Your past runs',
      'So I can fit your plan from day one',
      'When the file reaches your email, choose it here',
      'So I can fit your plan from day one, I want to see what you ran until today. You ask Garmin for one file, and it arrives in your email.',
      'Open the site and sign in to your Garmin account',
      'Tap Request Data Export',
      'Garmin site',
      'I asked for it',
      'I already have the file',
      'The file is on its way to your email',
      'It usually takes a day or two. When the email arrives, download the file and choose it here.',
      'Choose the file',
      'Uploading the runs',
      'Reading your run data…',
      'Checking your run data…',
      'One run was added successfully',
      '{count} runs were added successfully!',
      'Keep this screen open until it is done',
      'All your runs are already in the app',
      'They now show in your calendar and in your progress',
      'Finish',
      'This is not the file from Garmin. The right file arrives by email after the request.',
      'No runs from the last 3 months were found in this file',
      'This file belongs to another account. The file has to come from the account connected to your watch.',
      'The upload stopped in the middle. Choose the same file again to finish it.',
      'Your watch is not connected, so the runs have nowhere to go',
      'The upload failed. Nothing was changed, you can try again.',
      'Waiting for the past runs file',
      'Ask them whether the file arrived by email',
      'Past runs imported',
      'Last import',
      'Last import, by the athlete',
    ]) {
      assert.notEqual(t(key), key, key);
      assert.doesNotMatch(t(key), /נרצ|מתאמנ|המאמן/, key);
    }
  } finally {
    setLang('en');
  }
});

test('every string of the dialog has Hebrew', () => {
  setLang('he');
  try {
    for (const key of [
      'Import past runs',
      "Choose the file Garmin emailed the athlete after a data export request, or single activity files. Only runs from the last 3 months are imported.",
      'Choose file',
      'Reading the file…',
      'Checking the runs…',
      'Importing the runs…',
      'Activity files found',
      'Already in the app',
      'To be added',
      'Added',
      'Older than 3 months',
      'Not a run',
      'Could not be read',
      'Import',
      'Undo import',
      'The import was undone',
      'No new runs to add',
      'One run was added',
      '{count} runs were added',
      'None of the runs in this file matches a run already in the app. It may be the file of another athlete.',
      'No activity files from the last 3 months were found in this file',
      'This is not the file from Garmin. The right file arrives by email after the data export request.',
      "The athlete's watch is not connected, so the runs have nowhere to go",
      'The import failed. Nothing was changed, you can try again.',
      'The import stopped in the middle. Choose the same file again to finish it.',
    ]) {
      assert.notEqual(t(key), key, key);
      assert.doesNotMatch(t(key), /נרצ/, key);
    }
  } finally {
    setLang('en');
  }
});

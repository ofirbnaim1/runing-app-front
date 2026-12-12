import assert from 'node:assert/strict';
import test from 'node:test';
import { t } from '../i18n/i18n.ts';
import { setLang } from '../i18n/i18n.ts';
import { countHistoryImportOutcomes, historyImportNotBefore, looksLikeAnotherAthlete, newHistoryImportId } from './historyImport.ts';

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

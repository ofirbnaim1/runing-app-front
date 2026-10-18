import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { setLang, t } from '../i18n/i18n.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the race dialog and the profile goal use the h:m:s picker, labelled "זמן מטרה"', () => {
  const dialog = read('src/app/components/calendar-events/CalendarEventDialog.tsx');
  assert.match(dialog, /<DurationField/);
  assert.doesNotMatch(dialog, /placeholder="1:45:00"/);
  assert.match(read('src/app/components/profile/AthleteProfileEditorSections.tsx'), /<DurationField/);
  setLang('he');
  try {
    assert.equal(t('Goal time (optional)'), 'זמן מטרה (לא חובה)');
    assert.equal(t('Target time'), 'זמן מטרה');
    assert.equal(t('Goal time'), 'זמן מטרה');
  } finally {
    setLang('en');
  }
});

test('on touch the field opens the picker instead of the keyboard; with a mouse it stays typeable', () => {
  const field = read('src/app/components/DurationField.tsx');
  assert.match(field, /\(pointer: coarse\)/);
  assert.match(field, /readOnly=\{coarse\}/);
  assert.match(field, /inputMode=\{coarse \? 'none' : 'numeric'\}/);
  assert.match(field, /onChange=\{\(event\) => onChange\(event\.target\.value\)\}/);
  for (const label of ["t('Hours')", "t('Minutes')", "t('Seconds')"]) assert.ok(field.includes(label), label);
  assert.match(field, /min-h|h-11/);
});

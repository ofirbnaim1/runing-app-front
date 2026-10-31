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

test('inside a sheet the wheels stay tappable, settle on the middle value, and the time never sits under Clear', () => {
  const field = read('src/app/components/DurationField.tsx');
  const dialog = read('src/app/components/calendar-events/CalendarEventDialog.tsx');
  assert.match(field, /role="listbox"[\s\S]*data-vaul-no-drag=""/);
  assert.match(field, /onScroll=\{settle\}/);
  assert.match(field, /panelRef\.current\?\.scrollIntoView\(\{ block: 'nearest'/);
  // A dir="ltr" input flips its logical paddings away from the timer and Clear overlays.
  assert.doesNotMatch(field, /id=\{inputId\}\s+dir="ltr"/);
  // 2026-10-31: no row folds itself after a pick (date, distance); the next row used to land under the finger.
  assert.doesNotMatch(dialog, /patch\(\{ distanceKm: choice \}\);[\s\S]{0,200}setOpenRow\(null\);/);
  assert.doesNotMatch(dialog, /patch\(\{ date,[^}]*\}\); setOpenRow\(null\);/);
});

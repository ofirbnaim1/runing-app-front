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

test('on touch the field opens the keypad instead of the keyboard; with a mouse digits fill from the right', () => {
  const field = read('src/app/components/DurationField.tsx');
  assert.match(field, /\(pointer: coarse\)/);
  assert.match(field, /readOnly=\{coarse\}/);
  assert.match(field, /inputMode=\{coarse \? 'none' : 'numeric'\}/);
  assert.match(field, /onChange=\{\(event\) => setFromText\(event\.target\.value\)\}/);
  // Arrow keys change the part under the caret; the timer button opens the same keypad on a computer.
  assert.match(field, /ArrowUp/);
  assert.match(field, /stepDurationPart\(/);
  assert.match(field, /onClick=\{\(\) => setOpen\(\(current\) => !current\)\}/);
  assert.match(field, /min-h|h-11/);
});

test('2026-11-01: the goal-time wheels are gone; a timer keypad takes their place inside the sheet', () => {
  const field = read('src/app/components/DurationField.tsx');
  assert.doesNotMatch(field, /role="listbox"/);
  assert.doesNotMatch(field, /snap-mandatory/);
  assert.doesNotMatch(field, /onScroll=/);
  assert.match(field, /KEYPAD_KEYS = \['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'\]/);
  assert.match(field, /data-vaul-no-drag=""/);
  assert.match(field, /data-testid="duration-picker"/);
  assert.match(field, /panelRef\.current\?\.scrollIntoView\(\{ block: 'nearest'/);
  // 0:75:00 cannot be confirmed and says why.
  assert.match(field, /disabled=\{outOfRange\}/);
  assert.match(field, /t\('Minutes and seconds go up to 59'\)/);
  // 2026-11-01 (iPhone): the message used to appear above the open keypad and push every key a row down, so ⌫ hit 9.
  assert.match(field, /outOfRange && !open \? <p id=\{errorId\}/);
  assert.match(field, /className="g-small h-5 text-center text-g-bad"/);
  assert.match(field, /touch-manipulation/);
  // A dir="ltr" input flips its logical paddings away from the timer and Clear overlays.
  assert.doesNotMatch(field, /id=\{inputId\}\s+dir="ltr"/);
  const dialog = read('src/app/components/calendar-events/CalendarEventDialog.tsx');
  // 2026-10-31: no row folds itself after a pick (date, distance); the next row used to land under the finger.
  assert.doesNotMatch(dialog, /patch\(\{ distanceKm: choice \}\);[\s\S]{0,200}setOpenRow\(null\);/);
  assert.doesNotMatch(dialog, /patch\(\{ date,[^}]*\}\); setOpenRow\(null\);/);
  setLang('he');
  try {
    assert.equal(t('Minutes and seconds go up to 59'), 'דקות ושניות עד 59');
    assert.equal(t('Delete digit'), 'מחיקת ספרה');
  } finally {
    setLang('en');
  }
});

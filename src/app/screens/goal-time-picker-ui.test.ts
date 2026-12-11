import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { setLang, t } from '../i18n/i18n.ts';
import { goalPaceHint } from '../utils/editSheets.ts';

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
  assert.match(field, /panelRef\.current\?\.scrollIntoView\(\{ block: 'nearest' \}\)/);
  // 0:75:00 cannot be confirmed and says why.
  assert.match(field, /disabled=\{outOfRange\}/);
  assert.match(field, /t\('Minutes and seconds go up to 59'\)/);
  // 2026-11-01 (iPhone): the message used to appear above the open keypad and push every key a row down, so ⌫ hit 9.
  assert.match(field, /outOfRange && !open \? <p id=\{errorId\}/);
  assert.match(field, /className=\{`g-small h-5 text-center \$\{outOfRange \? 'text-g-bad' : 'text-g-muted'\}`\}/);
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

test('2026-12-10: the keypad shows the average pace of the goal time live, in its reserved line', () => {
  const field = read('src/app/components/DurationField.tsx');
  // On the phone the keypad covers the goal-time row, so the row's pace hint was hidden while typing.
  assert.match(field, /note\?: string;/);
  assert.match(field, /outOfRange \? t\('Minutes and seconds go up to 59'\) : note \? <bdi data-testid="duration-picker-note">\{note\}<\/bdi> : ''/);
  const dialog = read('src/app/components/calendar-events/CalendarEventDialog.tsx');
  assert.match(dialog, /note=\{goalPaceHint\(form\.distanceKm, form\.goalTime, form\.title\)\}/);
  // Open, the header drops the pace: on a computer it squeezed the label and broke "2:34:00" in two.
  assert.match(dialog, /hint=\{openRow === 'goalTime' \? undefined : goalPaceHint\(/);
  assert.match(field, /note && !outOfRange && !open \? <p className="g-small g-muted m-0" data-testid="duration-field-note">/);
  assert.match(read('src/app/components/profile/AthleteProfileEditorSections.tsx'), /note=\{goalPaceHint\('', values\.goalTargetTime/);
  assert.match(read('src/app/components/coach/race-calc/RacePlanFree.tsx'), /note=\{goalPaceHint\(/);
  const forecast = read('src/app/components/coach/race-forecast/RaceForecastParts.tsx');
  assert.match(forecast, /note=\{seconds != null && distanceKm > 0/);
  assert.doesNotMatch(forecast, /goal-adjuster-pace/, 'the pace shows once, from the field');
  setLang('he');
  try {
    assert.match(goalPaceHint('', '2:34:00', 'מרתון טבריה'), /3:39/);
  } finally {
    setLang('en');
  }
});

test('2026-12-11: the race calculator reference time is the app time field, not a bare text input', () => {
  const card = read('src/app/components/coach/race-calc/WhoCard.tsx');
  // The colon had to be typed by hand, under a format hint ("דד:שש או ש:דד:שש"), and the phone opened the system keyboard.
  assert.match(card, /<DurationField label=\{t\('Time'\)\} value=\{props\.refTime\} onChange=\{props\.onRefTimeChange\}/);
  assert.doesNotMatch(card, /id="rc-time"/);
  assert.doesNotMatch(card, /mm:ss or h:mm:ss/);
  // Side by side on a computer the select is as tall as the time field.
  assert.match(card, /id="rc-distance"[\s\S]{0,160}className="\[@media\(pointer:fine\)\]:h-11"/);
  // Digits fill from the right, so 4400 passes through 0:00:44: no forecast request for an impossible pace.
  assert.match(read('src/app/screens/PlanningRaceCalculator.tsx'), /if \(seconds \/ km < 100\) return null;/);
  // On a page (not a sheet) the keypad scrolls clear of the phone's floating tab bar, so Confirm is reachable.
  assert.match(read('src/app/components/DurationField.tsx'), /max-lg:scroll-mb-28/);
});

test('2026-11-04: a tap outside the keypad closes it only once the tap is complete, and on the phone it docks in the sheet tray', () => {
  const field = read('src/app/components/DurationField.tsx');
  // Closing on pointerdown collapsed the list under the finger (rows moved 160–240px before pointerup), so the
  // tap landed on the dialog or on another row: "the button does not respond / something else got pressed".
  assert.doesNotMatch(field, /addEventListener\('pointerdown'/);
  assert.match(field, /document\.addEventListener\('click', onClick\)/);
  assert.match(field, /panelRef\.current\?\.contains\(target\)/);
  // No smooth scroll: the keys travelled 181px for a quarter second after they could be tapped.
  assert.doesNotMatch(field, /behavior: 'smooth'/);
  // Phone: the keypad renders in the sheet tray (outside the scrolling body), so the list keeps its height.
  assert.match(field, /useContext\(SheetTrayContext\)/);
  assert.match(field, /createPortal\(panel, tray\)/);
  assert.match(field, /if \(open && !tray\) panelRef\.current\?\.scrollIntoView/);
  // Clear only clears; closing as well collapsed the keypad under the finger.
  assert.match(field, /className="g-btn" onClick=\{\(\) => onChange\(''\)\}>\{t\('Clear'\)\}/);
  const sheet = read('src/app/components/ui/bottom-sheet.tsx');
  assert.match(sheet, /export const SheetTrayContext = React\.createContext<HTMLDivElement \| null>\(null\)/);
  assert.match(sheet, /<div ref=\{setTray\} className="g-sheet-tray" data-vaul-no-drag="" \/>/);
  const css = read('src/styles/glass.css');
  assert.match(css, /\.g-sheet-tray:empty \{ display: none; \}/);
});

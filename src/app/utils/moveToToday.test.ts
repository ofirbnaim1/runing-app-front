import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  coachMovedTip,
  dayDotMonth,
  firstName,
  moveConfirmBody,
  moveConfirmTitleParts,
  moveOfferLine,
  moveResultMessage,
  moveWarningText,
  weekdayLong,
} from './moveToToday.ts';

setLang('he');

// 2026-12-16 is a Wednesday, 17 a Thursday, 18 a Friday.

test('the offer line mentions the watch only for an athlete who receives workouts on one', () => {
  assert.equal(moveOfferLine(true), 'רוצה לרוץ את האימון היום? אפשר להעביר אותו להיום, והוא יישלח לשעון שלך');
  assert.equal(moveOfferLine(false), 'רוצה לרוץ את האימון היום? אפשר להעביר אותו להיום');
});

test('the confirm text names both days; the watch sentence is left out without a watch', () => {
  assert.equal(
    moveConfirmBody('2026-12-17', '2026-12-18', true),
    'מחמישי, 17 בדצמבר, לשישי, 18 בדצמבר. האימון יישלח לשעון שלך, ויופיע בו אחרי סנכרון',
  );
  assert.equal(moveConfirmBody('2026-12-17', '2026-12-18', false), 'מחמישי, 17 בדצמבר, לשישי, 18 בדצמבר.');
});

test('the confirm title wraps the code: before and after, the code goes between them', () => {
  const { before, after } = moveConfirmTitleParts();
  assert.equal(`${before}HILL·8×(60s+90s↓)${after}`, 'האם להעביר את HILL·8×(60s+90s↓) להיום?');
});

test('the warning says what is next to the day, with the code isolated', () => {
  const isolated = (name: string) => `⁨${name}⁩`;
  assert.equal(moveWarningText({ kind: 'sameDay', name: 'FRTK' }), `היום כבר משובץ לך ${isolated('FRTK')}. שני אימונים קשים באותו יום`);
  assert.equal(moveWarningText({ kind: 'tomorrow', name: 'LONG' }), `מחר משובצת לך ${isolated('LONG')}. שני אימונים קשים ברצף`);
  assert.equal(moveWarningText({ kind: 'yesterday', name: 'INTV' }), `אתמול רצת ${isolated('INTV')}. שני אימונים קשים ברצף`);
});

test('the result message follows what happened to the watch', () => {
  assert.equal(moveResultMessage('sent'), 'האימון הועבר להיום ונשלח לשעון שלך');
  assert.equal(moveResultMessage('failed'), 'האימון הועבר להיום, אבל השליחה לשעון נכשלה');
  assert.equal(moveResultMessage('notConnected'), 'האימון הועבר להיום');
});

test('the coach chip bubble: first name, the old weekday and the short date', () => {
  assert.equal(coachMovedTip('מיכאל כהן', '2026-12-16'), 'מיכאל העביר מרביעי, 16.12');
  assert.equal(coachMovedTip('', '2026-12-16'), 'הספורטאי/ת העביר מרביעי, 16.12');
  assert.equal(coachMovedTip('מיכאל', null), '');
});

test('date pieces', () => {
  assert.equal(weekdayLong('2026-12-18'), 'שישי');
  assert.equal(dayDotMonth('2026-12-05'), '05.12');
  assert.equal(firstName('  Michael  Cohen '), 'Michael');
});

test('the athlete page offers the move only inside the run card, only to the athlete (source guard)', () => {
  const page = readFileSync('src/app/screens/ScheduledWorkoutDetails.tsx', 'utf8');
  assert.match(page, /isAthlete \? <MoveToTodaySection/);
  const section = readFileSync('src/app/components/workouts/MoveToTodaySection.tsx', 'utf8');
  assert.match(section, /if \(!workout\.canMoveToToday\) return null/);
  for (const other of ['src/app/screens/Home.tsx', 'src/app/screens/Workouts.tsx']) {
    try {
      assert.doesNotMatch(readFileSync(other, 'utf8'), /MoveToTodaySection|move-to-today/);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }
});

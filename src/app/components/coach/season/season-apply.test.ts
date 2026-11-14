// "Apply also to": which athletes are ticked, in what order they show, and what is sent for each.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeasonApplyRow, SeasonChangeRow } from '../../../api/planning-contracts.ts';
import { setLang } from '../../../i18n/i18n.ts';
import { warningText } from '../../../utils/seasonPlan.ts';
import { changeLabel, changeText, initialChangePicks } from './season-apply.ts';
import { blockedText, canApply, createLabel, existingText, initialPicks, matchText, orderRows, toTarget, typedKm } from './season-apply.ts';

setLang('he');

const row = (athleteId: string, extra: Partial<SeasonApplyRow> = {}): SeasonApplyRow => ({
  athleteId, existing: 'none', suggested: false, sameDistance: true, warnings: [], saved: false, weeks: 16, ...extra,
});
const names: Record<string, string> = { a: 'אביב', b: 'בר', c: 'גל', d: 'דנה', e: 'אלה' };
const nameOf = (id: string) => names[id];

test('only athletes with the same goal and level, and no plan of their own, are ticked from the start', () => {
  const rows = [
    row('a', { suggested: true }),
    row('b', { suggested: false }),
    row('c', { suggested: true, existing: 'approved' }),
    row('d', { suggested: true, blocked: 'no_target_race' }),
  ];
  assert.deepEqual(initialPicks(rows), ['a']);
});

test('suggested athletes come first, then the possible ones, then those with no race; by name inside each', () => {
  const rows = [
    row('d', { blocked: 'no_target_race' }), row('c'), row('b', { suggested: true }), row('a'), row('e', { suggested: true }),
  ];
  assert.deepEqual(orderRows(rows, nameOf).map((item) => item.athleteId), ['e', 'b', 'a', 'c', 'd']);
});

test('an athlete with no race cannot be ticked, and says why; one with a plan can, and says what ticking does', () => {
  assert.equal(canApply(row('a', { blocked: 'no_target_race' })), false);
  assert.match(blockedText(row('a', { blocked: 'no_target_race' }))!, /מירוץ יעד/);
  assert.equal(canApply(row('a', { blocked: 'no_weeks' })), false);
  assert.equal(canApply(row('a', { existing: 'approved' })), true);
  assert.match(existingText(row('a', { existing: 'approved' }))!, /מאושרת/);
  assert.match(existingText(row('a', { existing: 'draft' }))!, /טיוטה/);
  assert.equal(existingText(row('a')), null);
});

test('what is sent: the typed numbers, nothing for an empty field, and "replace" only for an athlete with a plan', () => {
  assert.deepEqual(toTarget(row('a'), { start: '45', peak: ' 72,5 ' }), { athleteId: 'a', startingWeeklyKm: 45, peakWeeklyKm: 72.5, replaceExisting: false });
  assert.deepEqual(toTarget(row('a'), undefined), { athleteId: 'a', startingWeeklyKm: null, peakWeeklyKm: null, replaceExisting: false });
  assert.equal(toTarget(row('a', { existing: 'draft' }), {}).replaceExisting, true);
  assert.equal(typedKm('abc'), null);
  assert.equal(typedKm('0'), null);
  assert.equal(typedKm('-4'), null);
});

test('a change is offered for the copies it would move, and each row says what moves', () => {
  const change = (athleteId: string, extra: Partial<SeasonChangeRow> = {}): SeasonChangeRow => ({ athleteId, status: 'draft', weeksChanged: 0, saved: false, ...extra });
  const rows = [change('a', { weeksChanged: 9 }), change('b'), change('c', { weeksChanged: 4, blocked: 'no_target_race' }), change('d', { weeksChanged: 1 })];
  assert.deepEqual(initialChangePicks(rows), ['a', 'd']);
  assert.equal(changeText(rows[0], '29 בנוב׳'), '9 שבועות משתנים, מהשבוע של 29 בנוב׳');
  assert.equal(changeText(rows[3], '6 בדצמ׳'), 'שבוע אחד משתנה, השבוע של 6 בדצמ׳');
  assert.equal(changeText(rows[1], ''), 'כבר באותו מבנה: אין מה לשנות');
  assert.match(changeText(rows[2], ''), /מירוץ היעד/);
  assert.equal(changeLabel(1), 'עדכון תכנית אחת');
  assert.equal(changeLabel(2), 'עדכון 2 תכניות');
});

test('the texts of the sheet are Hebrew and say the real thing', () => {
  assert.equal(matchText(row('a', { suggested: true })), 'אותו מרחק ורמה קרובה');
  assert.equal(matchText(row('a')), 'אותו מרחק, רמה אחרת');
  assert.equal(matchText(row('a', { sameDistance: false })), 'מרחק יעד אחר');
  assert.equal(createLabel(1), 'יצירת טיוטה אחת');
  assert.equal(createLabel(3), 'יצירת 3 טיוטות');
  assert.match(warningText({ code: 'blocks_shortened', count: 2 }), /קוצר ל-2 שבועות/);
  assert.match(warningText({ code: 'blocks_shortened', count: 1 }), /לשבוע אחד/);
  assert.match(warningText({ code: 'other_distance' }), /מרחק היעד שונה/);
});

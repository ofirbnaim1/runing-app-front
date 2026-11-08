import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import { nextWeekStart, planReadyHeading, planReadyTitle, planReadyWeekRange, planReadyWeeksToShow } from './plan-ready-card.ts';

setLang('he');

const clean = (text: string) => text.replace(/[⁦-⁩‎‏]/g, '');

// 2026-11-01 owner: the days read left to right (1 on the left, 7 on the right) as one unit, the month in full.
test('the week reads "1–7 בנובמבר", the days kept left to right', () => {
  assert.equal(clean(planReadyWeekRange('2026-11-01')), '1–7 בנובמבר');
  assert.match(planReadyWeekRange('2026-11-01'), /⁦\s*1–7\s*⁩/);
  assert.equal(clean(planReadyWeekRange('2026-10-25')), '25–31 באוקטובר');
  assert.equal(clean(planReadyTitle('2026-11-01')), 'התכנית לשבוע 1–7 בנובמבר מוכנה');
});

test('a week across two months names both', () => {
  assert.equal(clean(planReadyWeekRange('2026-11-29')), '29 בנובמבר – 5 בדצמבר');
});

test('the heading is the coach by name, the generic words only without one', () => {
  assert.equal(planReadyHeading('אופיר'), 'מאופיר');
  assert.equal(planReadyHeading('  '), 'מהמאמן/ת');
  assert.equal(planReadyHeading(undefined), 'מהמאמן/ת');
});

test('a card sent ahead is looked up on the next Sunday, across months and years', () => {
  assert.equal(nextWeekStart('2026-10-25'), '2026-11-01');
  assert.equal(nextWeekStart('2026-12-27'), '2027-01-03');
});

// 2026-11-08 owner: a plan sent on Friday or Saturday shows at once, not on Sunday, even while this week's card is open.
test("next week's card comes before this week's; a closed week is skipped", () => {
  assert.deepEqual(planReadyWeeksToShow('2026-11-08', []), ['2026-11-15', '2026-11-08']);
  assert.deepEqual(planReadyWeeksToShow('2026-11-08', ['2026-11-15']), ['2026-11-08']);
  assert.deepEqual(planReadyWeeksToShow('2026-11-08', ['2026-11-08']), ['2026-11-15']);
});

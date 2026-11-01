import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import { nextWeekStart, planReadySummary } from './plan-ready-card.ts';

setLang('he');

const clean = (text: string) => text.replace(/[\u2066-\u2069\u200e\u200f]/g, '');

test('plan-ready line = weekly target · quality count, nothing else', () => {
  assert.equal(clean(planReadySummary(45.4, 3)), 'יעד הנפח השבועי: 45 ק"מ · 3 אימוני איכות');
  assert.equal(clean(planReadySummary(null, 1)), 'אימון איכות אחד');
});

test('a card sent ahead is looked up on the next Sunday, across months and years', () => {
  assert.equal(nextWeekStart('2026-10-25'), '2026-11-01');
  assert.equal(nextWeekStart('2026-12-27'), '2027-01-03');
});

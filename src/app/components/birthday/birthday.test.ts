import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import { birthdayAgeToday, defaultBirthdayGreeting, greetingChips, shortDate, upcomingLabel, whatsAppLink, withClosed } from './birthday.ts';

test('age on the birthday only; 29 February is celebrated on 28 February in other years', () => {
  assert.equal(birthdayAgeToday('1992-02-06', '2026-02-06'), 34);
  assert.equal(birthdayAgeToday('1992-02-06', '2026-02-07'), null);
  assert.equal(birthdayAgeToday('2000-02-29', '2027-02-28'), 27);
  assert.equal(birthdayAgeToday('2000-02-29', '2028-02-28'), null);
  assert.equal(birthdayAgeToday('2000-02-29', '2028-02-29'), 28);
  assert.equal(birthdayAgeToday('', '2026-02-06'), null);
  assert.equal(birthdayAgeToday('1992', '2026-02-06'), null);
  assert.equal(birthdayAgeToday('2026-11-27', '2026-11-27'), null);
});

test('WhatsApp link: Israeli numbers get 972, too short means no link', () => {
  assert.equal(whatsAppLink('050-1234567', 'מזל טוב'), `https://wa.me/972501234567?text=${encodeURIComponent('מזל טוב')}`);
  assert.equal(whatsAppLink('+972 50 123 4567', 'x'), 'https://wa.me/972501234567?text=x');
  assert.equal(whatsAppLink('00972501234567', 'x'), 'https://wa.me/972501234567?text=x');
  assert.equal(whatsAppLink('', 'x'), null);
  assert.equal(whatsAppLink('1234', 'x'), null);
});

test('dates and the coming week line', () => {
  setLang('he');
  try {
    assert.equal(shortDate('2026-12-01'), '1.12');
    assert.equal(upcomingLabel({ name: 'חן זילבר', date: '2026-12-01', daysAway: 4 }), 'חן · יום שלישי 1.12');
    assert.equal(upcomingLabel({ name: 'חן זילבר', date: '2026-11-28', daysAway: 1 }), 'חן · מחר');
  } finally {
    setLang('en');
  }
});

test('Hebrew copy: the coach speaks for himself, chips greet by name, nothing about a surprise', () => {
  setLang('he');
  try {
    assert.equal(defaultBirthdayGreeting(), 'מאחל לך שנה של ריצות טובות, בלי פציעות ועם שיאים חדשים');
    const chips = greetingChips('חננאל');
    assert.deepEqual(chips.map((chip) => chip.label), ['שנה של ריצות טובות', 'שיאים חדשים', 'מחכה לראות אותך במירוץ']);
    for (const chip of chips) {
      assert.match(chip.text, /^יום הולדת שמח, חננאל!/);
      assert.doesNotMatch(chip.text, /הפתעה|המאמן/);
    }
  } finally {
    setLang('en');
  }
});

test('closed banners keep only the last few days', () => {
  assert.deepEqual(withClosed(['a', 'b', 'c', 'd'], 'e'), ['b', 'c', 'd', 'e']);
  assert.deepEqual(withClosed(['a'], 'a'), ['a']);
});

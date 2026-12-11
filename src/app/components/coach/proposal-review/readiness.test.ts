import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setLang } from '../../../i18n/i18n.ts';
import { levelText, levelTone, readinessLine, readinessLines } from './readiness.ts';

setLang('he');

test('every known gap has Hebrew words and an effect', () => {
  const codes = ['no_level', 'threshold_no_date', 'threshold_old', 'record_old', 'record_no_date', 'race_no_season_plan', 'no_season_plan', 'season_week_no_km', 'race_no_priority', 'no_rest_days', 'no_weekly_target'];
  for (const code of codes) {
    const line = readinessLine({ code, count: 2, date: '2027-02-21' });
    assert.ok(line, code);
    assert.match(line.text, /[א-ת]/, code);
    assert.match(line.effect, /[א-ת]/, code);
    assert.doesNotMatch(line.text + line.effect, /[{}]/, code);
  }
});

test('an unknown gap code is skipped, never printed raw', () => {
  assert.equal(readinessLine({ code: 'something_new' }), null);
  assert.deepEqual(readinessLines({ gaps: [{ code: 'something_new' }, { code: 'no_rest_days' }] }).map((line) => line.code), ['no_rest_days']);
});

test('only the threshold gaps offer "the pace is still right"', () => {
  assert.equal(readinessLine({ code: 'threshold_no_date' })?.canConfirmThreshold, true);
  assert.equal(readinessLine({ code: 'threshold_old', date: '2026-08-01' })?.canConfirmThreshold, true);
  assert.equal(readinessLine({ code: 'record_no_date', count: 1 })?.canConfirmThreshold, false);
});

test('dates and counts read as Hebrew', () => {
  assert.equal(readinessLine({ code: 'race_no_season_plan', date: '2027-02-21' })?.text, 'מירוץ ב-21.2 ואין תכנית עונה מאושרת');
  assert.equal(readinessLine({ code: 'record_no_date', count: 1 })?.text, 'לשיא אישי אחד אין תאריך');
  // 2026-12-10: a record older than six months holds the paces; the coach is told, with the race date.
  assert.equal(readinessLine({ code: 'record_old', date: '2026-03-01' })?.text, 'הקצבים מבוססים על מירוץ מ-1.3');
  assert.equal(readinessLine({ code: 'record_old', date: '2026-03-01' })?.canConfirmThreshold, false);
  assert.equal(readinessLine({ code: 'record_no_date', count: 3 })?.text, 'ל-3 שיאים אישיים אין תאריך');
});

test('level words and tones', () => {
  assert.equal(levelText({ level: 'established' }), 'רמה מבוססת');
  assert.equal(levelText({ level: 'provisional' }), 'רמה זמנית');
  assert.equal(levelText({ level: 'none' }), 'אין רמה');
  assert.deepEqual(['established', 'provisional', 'none'].map(levelTone), ['good', 'partial', 'bad']);
});

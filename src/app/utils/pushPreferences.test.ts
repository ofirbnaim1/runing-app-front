import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  DEFAULT_PUSH_PREFERENCES,
  normalizePushPreferences,
  pushAudienceForRole,
  pushIntroText,
  pushToggleItems,
  stepSuggestionsTime,
  suggestionsDayOptions,
} from './pushPreferences.ts';

test('role decides the audience: athletes are athletes, every staff role is coach side', () => {
  assert.equal(pushAudienceForRole('athlete'), 'athlete');
  assert.equal(pushAudienceForRole(' Athlete '), 'athlete');
  for (const role of ['coach', 'admin', 'owner', '', undefined, null]) {
    assert.equal(pushAudienceForRole(role), 'coach');
  }
});

test('coach toggles: finished workouts and the daily evening report', () => {
  assert.deepEqual(pushToggleItems('coach').map((item) => item.key), ['workoutCompleted', 'eveningReport', 'workoutComments', 'suggestionsReady']);
});

test('athlete toggles: plan changes and the evening reminder', () => {
  assert.deepEqual(pushToggleItems('athlete').map((item) => item.key), ['workoutChanges', 'tomorrowReminder', 'workoutComments']);
});

test('Hebrew copy of the toggles is natural and complete', () => {
  setLang('he');
  try {
    const athlete = pushToggleItems('athlete');
    assert.equal(athlete[0].label, 'שינויים באימונים');
    assert.equal(athlete[1].label, 'תזכורת ערב לאימון של מחר');
    const coach = pushToggleItems('coach');
    assert.equal(coach[1].label, 'דו״ח ערב יומי');
    for (const item of [...athlete, ...coach]) {
      assert.match(item.hint, /[א-ת]/);
      assert.match(item.label, /[א-ת]/);
    }
    assert.match(pushIntroText('athlete'), /המאמן/);
    assert.match(pushIntroText('coach'), /דו״ח ערב/);
  } finally {
    setLang('en');
  }
});

test('an older backend that only returns workoutCompleted keeps the other toggles on', () => {
  assert.deepEqual(normalizePushPreferences({ workoutCompleted: false }), { ...DEFAULT_PUSH_PREFERENCES, workoutCompleted: false });
  assert.deepEqual(normalizePushPreferences(undefined), DEFAULT_PUSH_PREFERENCES);
  assert.deepEqual(normalizePushPreferences({ eveningReport: false, tomorrowReminder: false }), {
    workoutCompleted: true,
    eveningReport: false,
    workoutChanges: true,
    tomorrowReminder: false,
    workoutComments: true,
    suggestionsReady: true,
    suggestionsReadyDay: 4,
    suggestionsReadyTime: '20:00',
  });
  assert.deepEqual(
    normalizePushPreferences({ suggestionsReady: false, suggestionsReadyDay: 0, suggestionsReadyTime: '07:30' }),
    { ...DEFAULT_PUSH_PREFERENCES, suggestionsReady: false, suggestionsReadyDay: 0, suggestionsReadyTime: '07:30' },
  );
});

test('the suggestions push time moves in half hours and wraps around midnight', () => {
  assert.equal(stepSuggestionsTime('20:00', 30), '20:30');
  assert.equal(stepSuggestionsTime('20:00', -30), '19:30');
  assert.equal(stepSuggestionsTime('23:30', 30), '00:00');
  assert.equal(stepSuggestionsTime('00:00', -30), '23:30');
  assert.equal(stepSuggestionsTime(undefined, 30), '20:30');
  setLang('he');
  try {
    assert.deepEqual(suggestionsDayOptions().map((item) => item.label), ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']);
  } finally {
    setLang('en');
  }
});

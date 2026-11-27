import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  DEFAULT_PUSH_PREFERENCES,
  normalizePushPreferences,
  pushAudienceForRole,
  pushIntroText,
  pushToggleItems,
} from './pushPreferences.ts';

test('role decides the audience: athletes are athletes, every staff role is coach side', () => {
  assert.equal(pushAudienceForRole('athlete'), 'athlete');
  assert.equal(pushAudienceForRole(' Athlete '), 'athlete');
  for (const role of ['coach', 'admin', 'owner', '', undefined, null]) {
    assert.equal(pushAudienceForRole(role), 'coach');
  }
});

test('coach toggles: finished workouts and messages, no evening report', () => {
  assert.deepEqual(pushToggleItems('coach').map((item) => item.key), ['workoutCompleted', 'workoutComments', 'birthdays']);
});

test('athlete toggles: plan changes and the evening reminder', () => {
  assert.deepEqual(pushToggleItems('athlete').map((item) => item.key), ['workoutChanges', 'tomorrowReminder', 'workoutComments', 'birthdays']);
});

test('Hebrew copy of the toggles is natural and complete', () => {
  setLang('he');
  try {
    const athlete = pushToggleItems('athlete');
    assert.equal(athlete[0].label, 'שינויים באימונים');
    assert.equal(athlete[1].label, 'תזכורת ערב לאימון של מחר');
    const coach = pushToggleItems('coach');
    assert.equal(coach[1].label, 'הודעות מספורטאים');
    for (const item of [...athlete, ...coach]) {
      assert.match(item.hint, /[א-ת]/);
      assert.match(item.label, /[א-ת]/);
    }
    assert.match(pushIntroText('athlete'), /המאמן/);
    assert.match(pushIntroText('coach'), /שולח הודעה/);
    assert.doesNotMatch(pushIntroText('coach'), /דו״ח ערב/);
  } finally {
    setLang('en');
  }
});

test('an older backend that only returns workoutCompleted keeps the other toggles on', () => {
  assert.deepEqual(normalizePushPreferences({ workoutCompleted: false }), { ...DEFAULT_PUSH_PREFERENCES, workoutCompleted: false });
  assert.deepEqual(normalizePushPreferences(undefined), DEFAULT_PUSH_PREFERENCES);
  assert.deepEqual(normalizePushPreferences({ workoutChanges: false, tomorrowReminder: false }), {
    workoutCompleted: true,
    workoutChanges: false,
    tomorrowReminder: false,
    workoutComments: true,
    birthdays: true,
  });
});

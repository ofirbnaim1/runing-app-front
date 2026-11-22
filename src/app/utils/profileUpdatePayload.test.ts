import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  buildEditableProfilePayload,
  changedProfileFields,
  hasGoalChanges,
  type ProfileFormValues,
  type ProfileParsedValues,
} from './profileUpdatePayload.ts';

const values: ProfileFormValues = {
  firstName: 'Avi',
  lastName: 'Runner',
  email: 'Avi@Example.com ',
  phone: '050-0000000',
  address: 'Tel Aviv',
  workplaceName: 'Acme',
  dateOfBirth: '1990-05-01',
  goalName: 'Berlin Marathon',
  goalDate: '2026-09-27',
};

const parsed: ProfileParsedValues = {
  base10kPaceSeconds: 300,
  maxHr: 188,
  pb5k: 1500,
  pb10k: null,
  pb15k: null,
  pbHalf: null,
  pbMarathon: null,
  goalTargetTime: '3:05:00',
};

const records = {
  fiveKm: { timeSeconds: 1500, date: '2026-03-01', eventLocation: 'Park run', notes: '' },
  tenKm: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
  fifteenKm: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
  halfMarathon: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
  marathon: { timeSeconds: null, date: '', eventLocation: '', notes: '' },
};

function build(overrides: Partial<ProfileFormValues> = {}, parsedOverrides: Partial<ProfileParsedValues> = {}, athleteMode = true) {
  return buildEditableProfilePayload({
    values: { ...values, ...overrides },
    parsed: { ...parsed, ...parsedOverrides },
    profileImageUrl: 'https://api.example/images/avi.png',
    athleteMode,
    personalRecords: records,
  });
}

test('unchanged form sends no fields', () => {
  assert.deepEqual(changedProfileFields(build(), build()), {});
});

test('only the edited field is sent', () => {
  assert.deepEqual(changedProfileFields(build(), build({ phone: '050-1234567' })), { phone: '050-1234567' });
});

test('changing a name also sends the derived full name', () => {
  assert.deepEqual(changedProfileFields(build(), build({ firstName: 'Avraham' })), {
    firstName: 'Avraham',
    fullName: 'Avraham Runner',
  });
});

test('a changed PB sends records with their stored metadata and the PB set', () => {
  const changes = changedProfileFields(build(), build({}, { pb10k: 3000 }));

  assert.deepEqual(Object.keys(changes).sort(), ['personalBests', 'personalRecords']);
  assert.equal(changes.personalRecords?.fiveKm.eventLocation, 'Park run');
  assert.equal(changes.personalRecords?.tenKm.timeSeconds, 3000);
  assert.equal(changes.personalBests?.tenKm, 3000);
});

test('clearing a value is sent explicitly so the server clears it', () => {
  assert.deepEqual(changedProfileFields(build(), build({}, { maxHr: null })), { maxHr: null });
  assert.deepEqual(changedProfileFields(build(), build({ address: '  ' })), { address: '' });
});

test('D5 resting HR and LTHR are sent only when edited, and null clears them', () => {
  const baseline = build({}, { restingHr: 50, lthr: 170 });
  assert.deepEqual(changedProfileFields(baseline, build({}, { restingHr: 50, lthr: 170 })), {});
  assert.deepEqual(changedProfileFields(baseline, build({}, { restingHr: 48, lthr: 170 })), { restingHr: 48 });
  assert.deepEqual(changedProfileFields(baseline, build({}, { restingHr: 50, lthr: null })), { lthr: null });
});

test('callers that do not pass the D5 fields never send them', () => {
  const payload = build();
  assert.equal('restingHr' in payload, false);
  assert.equal('lthr' in payload, false);
  assert.equal('restingHr' in build({}, { restingHr: 50 }, false), false);
});

test('fields this screen does not edit are never part of the payload', () => {
  const payload = build();
  for (const key of ['bio', 'preferredDistance', 'weeklyMileageKm', 'notes', 'maxPaceSecondsPerKm', 'age']) {
    assert.equal(key in payload, false, `${key} must not be sent`);
  }
});

test('non-athletes only send account fields', () => {
  const payload = build({}, {}, false);

  assert.deepEqual(Object.keys(payload).sort(), [
    'address', 'dateOfBirth', 'email', 'firstName', 'fullName', 'lastName', 'phone', 'profileImageUrl',
  ]);
});

test('goal changes are detected for the goal endpoint', () => {
  assert.equal(hasGoalChanges(changedProfileFields(build(), build({ goalDate: '2026-10-11' }))), true);
  assert.equal(hasGoalChanges(changedProfileFields(build(), build({ phone: '1' }))), false);
});

test('without a loaded baseline everything editable is sent', () => {
  assert.deepEqual(changedProfileFields(null, build()), build());
});

test('Profile screen no longer blanks fields it does not edit', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../components/me/ProfileEditor.tsx'), 'utf8');

  for (const blanked of ["bio: ''", "preferredDistance: ''", 'weeklyMileageKm: null', "notes: ''", 'maxPaceSecondsPerKm: null']) {
    assert.equal(source.includes(blanked), false, `${blanked} must not be sent`);
  }
  assert.ok(source.includes('changedProfileFields(baselinePayload'));
});

test('gender is part of the payload only when the form carries it, and only an athlete sends it', () => {
  assert.equal('gender' in build(), false);
  assert.deepEqual(changedProfileFields(build({ gender: '' }), build({ gender: 'female' })), { gender: 'female' });
  assert.deepEqual(changedProfileFields(build({ gender: 'male' }), build({ gender: '' })), { gender: '' });
  assert.deepEqual(changedProfileFields(build({ gender: 'male' }), build({ gender: 'male' })), {});
  assert.equal('gender' in build({ gender: 'male' }, {}, false), false);
});

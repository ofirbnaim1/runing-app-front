import assert from 'node:assert/strict';
import test from 'node:test';
import { scheduleAthleteName } from './athlete-name.ts';

test('an athlete name is the display name, else first and last name, else the e-mail', () => {
  const athletes = [
    { athleteId: 'a1', displayName: 'Dana Levi', email: 'dana@example.com' },
    { athleteId: 'a2', displayName: '', firstName: 'Noa', lastName: 'Cohen', email: 'noa@example.com' },
    { athleteId: 'a3', displayName: '', firstName: '', lastName: '', email: 'tal@example.com' },
  ];
  assert.deepEqual(athletes.map(scheduleAthleteName), ['Dana Levi', 'Noa Cohen', 'tal@example.com']);
  assert.equal(scheduleAthleteName({ athleteId: 'x' }), 'Athlete');
});

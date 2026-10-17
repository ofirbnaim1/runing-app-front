import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { REQUIRED_ATHLETE_FIELDS, findMissingRequired } from './athleteFormValidation.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('submitting an empty form reports every required field at once', () => {
  const missing = findMissingRequired({ firstName: '', lastName: '  ', email: '', basePace: '' });
  assert.deepEqual(Object.keys(missing).sort(), ['basePace', 'email', 'firstName', 'lastName']);
  assert.equal(missing.firstName, 'First name is required.');
  assert.equal(missing.basePace, 'Threshold pace is required.');
});

test('only the missing fields are marked', () => {
  const missing = findMissingRequired({ firstName: 'Dana', lastName: 'Levi', email: '', basePace: '330' });
  assert.deepEqual(missing, { email: 'Email is required.' });
  assert.deepEqual(findMissingRequired({ firstName: 'Dana', lastName: 'Levi', email: 'd@x.co', basePace: '330' }), {});
});

test('the create-athlete form marks required fields with a red asterisk and shows errors under the field', () => {
  assert.deepEqual([...REQUIRED_ATHLETE_FIELDS], ['firstName', 'lastName', 'email', 'basePace']);
  const sections = read('src/app/components/profile/AthleteProfileEditorSections.tsx');
  for (const key of ['firstName', 'lastName', 'email', 'basePace']) assert.ok(sections.includes(`requiredMark('${key}')`), key);
  assert.match(sections, /text-\[var\(--g-negative,#ff6b6b\)\]/);
  const screen = read('src/app/screens/PlanningAthletes.tsx');
  assert.match(screen, /requiredFields=\{REQUIRED_ATHLETE_FIELDS\}/);
  assert.match(screen, /fieldErrors=\{identityErrors\}/);
  // The required checks no longer throw a general message.
  assert.doesNotMatch(screen, /throw new Error\(t\('First name is required\.'\)\)/);
});

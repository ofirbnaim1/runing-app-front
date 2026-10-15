import assert from 'node:assert/strict';
import test from 'node:test';
import { findLoginProblem, readLoginCredentials } from './loginForm.ts';

const form = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

test('autofilled form values win over empty state', () => {
  assert.deepEqual(
    readLoginCredentials(form({ email: ' maya@club.com ', password: 'secret' }), { email: '', password: '' }),
    { email: 'maya@club.com', password: 'secret' },
  );
});

test('state is used when the form has no value', () => {
  assert.deepEqual(
    readLoginCredentials(form({}), { email: 'noa@club.com', password: 'pw' }),
    { email: 'noa@club.com', password: 'pw' },
  );
  assert.deepEqual(readLoginCredentials(null, { email: '', password: '' }), { email: '', password: '' });
});

test('the password is sent exactly as typed', () => {
  assert.equal(readLoginCredentials(form({ email: 'a@b.c', password: ' pass ' }), { email: '', password: '' }).password, ' pass ');
});

test('a missing field is reported, email first', () => {
  assert.deepEqual(findLoginProblem({ email: '', password: '' }), { field: 'email', message: 'Enter your email address.' });
  assert.deepEqual(findLoginProblem({ email: '  ', password: 'x' })?.field, 'email');
  assert.deepEqual(findLoginProblem({ email: 'a@b.c', password: '' }), { field: 'password', message: 'Enter your password.' });
  assert.equal(findLoginProblem({ email: 'a@b.c', password: 'x' }), null);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('Sign in is never disabled just because the fields look empty (autofill)', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.match(login, /disabled=\{isLoading\}/);
  assert.doesNotMatch(login, /disabled=\{[^}]*!email/);
  assert.doesNotMatch(login, /if \(!email \|\| !password\) return;/);
  // Validated on submit, from the form elements.
  assert.match(login, /const credentials = readLoginCredentials\(new FormData\(form\), \{ email, password \}\);/);
  assert.match(login, /const problem = findLoginProblem\(credentials\);/);
  assert.match(login, /await login\(credentials\.email, credentials\.password\)/);
  assert.match(login, /<form onSubmit=\{handleContinue\} className="flex flex-col gap-4" noValidate>/);
  assert.match(login, /name="email"/);
  assert.match(login, /name="password"/);
});

test('on phones the form comes right after a small brand row; the hero is desktop only', () => {
  const login = read('src/app/screens/Login.tsx');

  const brandRow = login.indexOf('className="self-start lg:hidden"');
  const hero = login.indexOf('className="hidden min-w-0 flex-col gap-9 lg:flex"');
  const form = login.indexOf('aria-labelledby="login-title"');
  assert.ok(brandRow > 0 && brandRow < hero && hero < form);
  assert.doesNotMatch(login, /g-chips/);
  assert.doesNotMatch(login, /mt-auto/);
  assert.match(login, /<AuthHeadline className="text-\[64px\]" \/>/);
});

test('the forgot-password help is unchanged', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.match(login, /onClick=\{\(\) => setShowResetHelp\(\(shown\) => !shown\)\}/);
  assert.match(login, /aria-controls="login-reset-help"/);
  assert.match(login, /\{PASSWORD_RESET_HELP_MESSAGE\}/);
});

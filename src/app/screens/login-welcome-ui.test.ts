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

  const brandRow = login.indexOf('<div className="flex items-center justify-between gap-3 lg:hidden">');
  const hero = login.indexOf('className="hidden min-w-0 flex-col gap-9 lg:flex"');
  const form = login.indexOf('aria-labelledby="login-title"');
  assert.ok(brandRow > 0 && brandRow < hero && hero < form);
  assert.doesNotMatch(login, /g-chips/);
  assert.doesNotMatch(login, /mt-auto/);
  assert.match(login, /<AuthHeadline className="text-\[64px\]" \/>/);
});

test('the forgot-password link opens the inline reset form', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.match(login, /onClick=\{\(\) => setShowForgotPassword\(\(shown\) => !shown\)\}/);
  assert.match(login, /aria-controls="login-forgot-password"/);
  assert.match(login, /<ForgotPasswordPanel id="login-forgot-password"/);
});

test('Welcome: one headline, a planned-vs-actual illustration, three steps and two actions', () => {
  const welcome = read('src/app/screens/Welcome.tsx');

  assert.equal(welcome.match(/<h1 /g)?.length, 1);
  assert.match(welcome, /role="img"/);
  assert.match(welcome, /<svg/);
  assert.match(welcome, /Planned[\s\S]*Actual/);
  assert.match(welcome, /title: tk\('Your coach plans'\)[\s\S]*title: tk\('Garmin syncs'\)[\s\S]*title: tk\('You compare'\)/);
  assert.match(welcome, /Works with Garmin/);
  assert.match(welcome, /<Link to="\/login" className="g-btn g-btn-accent[^"]*">\{t\('Sign in'\)\}<\/Link>/);
  assert.match(welcome, /I'm a coach, how do I join\?/);
  assert.match(welcome, /aria-expanded=\{showJoin\}/);
  assert.match(welcome, /aria-controls="welcome-coach-join"/);
});

test('Welcome: the coach contact is a mailto shown as selectable text', () => {
  const welcome = read('src/app/screens/Welcome.tsx');

  assert.match(welcome, /<a href=\{mailto\} className="[^"]*select-all[^"]*">\s*\{CONTACT_EMAIL\}\s*<\/a>/);
  assert.match(read('src/app/copy/contact.ts'), /VITE_CONTACT_EMAIL/);
});

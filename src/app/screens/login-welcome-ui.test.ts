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
  // Only the legal footer is pinned to the bottom; the form stays right under the brand row.
  assert.equal(login.match(/mt-auto/g)?.length, 1);
  assert.match(login, /<AuthFooterLinks\s+className="mt-auto lg:col-span-2"/);
  assert.match(login, /<AuthHeadline className="text-\[64px\]" \/>/);
});

test('the forgot-password help is unchanged', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.match(login, /onClick=\{\(\) => setShowResetHelp\(\(shown\) => !shown\)\}/);
  assert.match(login, /aria-controls="login-reset-help"/);
  assert.match(login, /\{t\(PASSWORD_RESET_HELP_MESSAGE\)\}/);
});

test('Welcome: the club mark, one headline, the club name on one line, one Sign in button; no coach join here', () => {
  const welcome = read('src/app/screens/Welcome.tsx');

  assert.equal(welcome.match(/<h1 /g)?.length, 1);
  assert.match(welcome, /<ClubMark \/>/);
  assert.match(welcome, /t\('Welcome to the club'\)/);
  assert.doesNotMatch(welcome, /your training, in one place/);
  assert.match(welcome, /<FitOneLine[^>]*><bdi>\{name\}<\/bdi><\/FitOneLine>/);
  assert.equal(welcome.match(/className="g-btn /g)?.length, 1);
  assert.match(welcome, /<Link to="\/login" className="g-btn g-btn-accent[^"]*">\{t\('Sign in'\)\}<\/Link>/);
  assert.doesNotMatch(welcome, /Coaches\? How to join/);
});

test('Login: "no account" line, and the one coach-join link sits in the footer with a selectable mailto', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.match(login, /t\('No account\? Your coach will invite you\.'\)/);
  assert.match(login, /<AuthFooterLinks[\s\S]*t\('Coaches\? How to join'\)/);
  assert.match(login, /aria-controls="login-coach-join"/);
  assert.match(login, /<a href=\{coachMailto\} className="[^"]*select-all[^"]*">\{CONTACT_EMAIL\}<\/a>/);
  assert.match(read('src/app/copy/contact.ts'), /VITE_CONTACT_EMAIL/);
});

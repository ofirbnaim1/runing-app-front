import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('Login offers no way to request or display a password', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.doesNotMatch(login, /forgotPassword|temporaryPassword|Temporary Password|clipboard/);
  assert.match(login, /PASSWORD_RESET_HELP_MESSAGE = tk\('Ask your coach to reset your password\. Coaches can ask their club owner\.'\)/);
  assert.match(login, /\{showResetHelp \? \(/);
});

test('the API layer has no call to the disabled reset endpoint', () => {
  assert.doesNotMatch(read('src/app/api/runcompare.ts'), /forgot-password|forgotPassword/);
  assert.doesNotMatch(read('src/app/api/contracts.ts'), /ForgotPassword/);
});

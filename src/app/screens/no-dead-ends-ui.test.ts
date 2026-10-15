import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('Connect Garmin offers "Not now" to Home instead of a Back that signs the athlete out', () => {
  const screen = read('src/app/screens/ConnectGarmin.tsx');

  assert.doesNotMatch(screen, /Back to login/);
  assert.doesNotMatch(screen, /handleBackToLogin/);
  assert.match(screen, /topAction=\{\([\s\S]*?onClick=\{\(\) => navigate\('\/'\)\}[\s\S]*?Not now[\s\S]*?\)\}/);
});

test('Connect Garmin has one retry action: the primary button, not a second link in the error', () => {
  const screen = read('src/app/screens/ConnectGarmin.tsx');

  assert.doesNotMatch(screen, /Try Garmin connection again/);
  assert.equal(screen.match(/onClick=\{handleConnect\}|onClick=\{\(\) => void handleConnect\(\)\}/g)?.length, 1);
});

test('Change Password signs out only during a forced password change', () => {
  const screen = read('src/app/screens/ChangePassword.tsx');

  assert.doesNotMatch(screen, /mustChangePassword \|\| error/);
  assert.match(screen, /\{mustChangePassword \? \(\s*<button type="button" onClick=\{\(\) => void handleBackToLogin\(\)\}/);
  assert.equal(screen.match(/handleBackToLogin\(\)/g)?.length, 1);
});

test('Change Password keeps the success message on screen until the person moves on', () => {
  const screen = read('src/app/screens/ChangePassword.tsx');
  const submit = screen.slice(screen.indexOf('const submit = async'), screen.indexOf('const describedBy'));

  assert.doesNotMatch(submit, /navigate\(|refresh\(/);
  assert.match(submit, /setSuccess\('Your password is updated\.'\)/);
  assert.match(screen, /\{success \? \([\s\S]*?role="status"[\s\S]*?\{success\}/);
  // Forced flow: continue into the app after refreshing the session. Otherwise: back to Settings.
  assert.match(screen, /const handleContinue = async \(\) => \{\s*await refresh\(\);\s*navigate\('\/', \{ replace: true \}\);/);
  assert.match(screen, /onClick=\{\(\) => void handleContinue\(\)\}[\s\S]*?Continue/);
  assert.match(screen, /onClick=\{\(\) => navigate\('\/settings'\)\}[\s\S]*?Back to Settings/);
});

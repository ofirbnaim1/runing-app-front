import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

test('athletes get the notifications prompt first (gender lives in You), with the way to turn it off in You', () => {
  const prompt = read('src/app/components/me/NotificationsPrompt.tsx');
  assert.match(read('src/app/routes.tsx'), /isAthleteNav \? <NotificationsPrompt \/> : null/);
  assert.doesNotMatch(read('src/app/routes.tsx'), /GenderPrompt/);
  // Already allowed by the browser: subscribe without asking again.
  assert.match(prompt, /if \(env\.permission === 'granted'\) \{\s*await subscribeThisDevice\(config\.publicKey\);/);
  assert.match(prompt, /Notification\.requestPermission\(\)/);
  assert.match(prompt, /You can turn this off any time in You\./);
  assert.match(read('src/app/i18n/he/me.ts'), /אפשר לכבות בכל רגע במסך ׳אני׳/);
});

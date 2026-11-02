import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

test('athletes get the notifications prompt first (gender lives in You), with the way to turn it off in You', () => {
  const prompt = read('src/app/components/me/NotificationsPrompt.tsx');
  assert.match(read('src/app/routes.tsx'), /showBottomNav \? <NotificationsPrompt \/> : null/);
  assert.doesNotMatch(read('src/app/routes.tsx'), /GenderPrompt/);
  // Already allowed by the browser: subscribe without asking again.
  assert.match(prompt, /if \(env\.permission === 'granted'\) \{\s*await subscribeThisDevice\(config\.publicKey\);/);
  assert.match(prompt, /Notification\.requestPermission\(\)/);
  assert.match(prompt, /You can turn this off any time in You\./);
  assert.match(read('src/app/i18n/he/me.ts'), /אפשר לכבות בכל רגע במסך ׳אני׳/);
});

test('coaches get the prompt too (new address = new device), and a device turned off in You is never re-subscribed by itself', () => {
  const prompt = read('src/app/components/me/NotificationsPrompt.tsx');
  assert.doesNotMatch(prompt, /if \(!isAthlete\) return null/);
  assert.match(prompt, /pushTurnedOffHere\(\)\) return undefined/);
  assert.match(read('src/app/components/PushNotificationsCard.tsx'), /rememberPushTurnedOff\(true\)/);
  assert.match(read('src/app/utils/pushDevice.ts'), /rememberPushTurnedOff\(false\);\s*await savePushSubscription/);
  assert.match(read('src/app/i18n/he/me.ts'), /התראות על הספורטאים/);
});

test('a changed push endpoint is re-saved on open and on return to the app, naming the endpoint it replaces', () => {
  const prompt = read('src/app/components/me/NotificationsPrompt.tsx');
  const device = read('src/app/utils/pushDevice.ts');
  assert.match(prompt, /pushEndpointChanged\(subscription\)\) await subscribeThisDevice\(config\.publicKey\)/);
  assert.match(prompt, /addEventListener\('visibilitychange', onVisible\)/);
  assert.match(device, /replacesEndpoint: endpointToReplace\(readSavedEndpoint\(\), json\.endpoint\)/);
  assert.match(device, /rememberSavedEndpoint\(json\.endpoint\)/);
  // Unregistering the service worker deletes an iPhone's push subscription.
  const html = read('index.html');
  assert.match(html, /r\.update\(\)/);
  assert.doesNotMatch(html, /unregister\(\)/);
});

import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-02: the coach's iPhone got no push for Yuval, Aviv and Ofir finishing their workouts. The boot guard
// unregistered the service worker after a deploy, which on an iPhone deletes the push subscription, and the push
// service kept accepting messages for the dead endpoint. The guard now only refreshes the worker, and a device whose
// endpoint changed tells the server which endpoint it replaces.
test.use({ storageState: authFile('noa') });

test('the boot guard never unregisters the service worker', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('r.update()');
  expect(html).not.toContain('unregister()');
});

test('a device whose push endpoint changed re-saves it and names the endpoint it replaces', async ({ page }) => {
  const saved: Array<Record<string, unknown>> = [];
  await page.route(/\/api\/notifications\/push\/config(\?|$)/, (route) => route.fulfill({ json: { enabled: true, publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' } }));
  await page.route(/\/api\/notifications\/push\/subscriptions(\?|$)/, async (route) => {
    if (route.request().method() === 'POST') saved.push(route.request().postDataJSON());
    await route.fulfill({ json: { subscriptionCount: 1 } });
  });
  await page.addInitScript(() => {
    localStorage.setItem('rc.pushEndpoint', 'https://web.push.apple.com/old');
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    const subscription = {
      endpoint: 'https://web.push.apple.com/new',
      toJSON: () => ({ endpoint: 'https://web.push.apple.com/new', keys: { p256dh: 'p', auth: 'a' } }),
    };
    // The iPhone project runs as the home-screen app, where push works.
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    Object.defineProperty(navigator.serviceWorker, 'ready', {
      get: () => Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription), subscribe: () => Promise.resolve(subscription) } }),
    });
  });
  await page.goto('/');
  await expect.poll(() => saved.length).toBeGreaterThan(0);
  expect(saved[0].endpoint).toBe('https://web.push.apple.com/new');
  expect(saved[0].replacesEndpoint).toBe('https://web.push.apple.com/old');
  expect(await page.evaluate(() => localStorage.getItem('rc.pushEndpoint'))).toBe('https://web.push.apple.com/new');
});

// 2026-12-14: the coach got no push when Yuval finished her workout. His iPhone's endpoint had been saved while he
// was signed in to his athlete account, and the device only remembered "this endpoint is saved", not for whom, so
// the coach account kept an older endpoint.
test('an endpoint saved by another account on this device is saved again for the signed-in account', async ({ page }) => {
  const saved: Array<Record<string, unknown>> = [];
  await page.route(/\/api\/notifications\/push\/config(\?|$)/, (route) => route.fulfill({ json: { enabled: true, publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' } }));
  await page.route(/\/api\/notifications\/push\/subscriptions(\?|$)/, async (route) => {
    if (route.request().method() === 'POST') saved.push(route.request().postDataJSON());
    await route.fulfill({ json: { subscriptionCount: 1 } });
  });
  await page.addInitScript(() => {
    localStorage.setItem('rc.pushEndpoint', 'https://web.push.apple.com/same');
    localStorage.setItem('rc.pushEndpointBy', 'someone-else@example.com');
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    const subscription = {
      endpoint: 'https://web.push.apple.com/same',
      toJSON: () => ({ endpoint: 'https://web.push.apple.com/same', keys: { p256dh: 'p', auth: 'a' } }),
    };
    Object.defineProperty(navigator, 'standalone', { get: () => true });
    Object.defineProperty(navigator.serviceWorker, 'ready', {
      get: () => Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription), subscribe: () => Promise.resolve(subscription) } }),
    });
  });
  await page.goto('/');
  await expect.poll(() => saved.length).toBeGreaterThan(0);
  expect(saved[0].endpoint).toBe('https://web.push.apple.com/same');
  expect(saved[0].replacesEndpoint).toBeUndefined();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('rc.pushEndpointBy'))).not.toBe('someone-else@example.com');
});

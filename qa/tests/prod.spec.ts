import { test, expect } from '@playwright/test';
import { PageAudit } from './checks';

// Production after a deploy, read-only: nobody logs in, nothing is written, no athlete gets a push.
// Catches the blank app of 2026-10-26 (the edge served HTML as the entry script) and a deploy that did not land
// (the build id the app prints is not the commit on main). QA_EXPECTED_SHA = the front's origin/main commit.

const PROD = process.env.QA_PROD_URL ?? 'https://coachofir.com';

test('production opens and runs the latest main', async ({ page, request }, info) => {
  const audit = new PageAudit(page, info, 'prod-after-deploy');
  const problems: string[] = [];

  const html = await request.get(`${PROD}/`);
  expect(html.status(), 'home page status').toBe(200);
  const body = await html.text();
  const assets = [...body.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  if (!assets.length) problems.push('the home page names no /assets/ script or style');
  for (const asset of assets) {
    const response = await request.get(`${PROD}${asset}`);
    const type = response.headers()['content-type'] ?? '';
    const want = asset.endsWith('.js') ? 'javascript' : 'css';
    if (response.status() !== 200 || !type.includes(want)) problems.push(`${asset}: ${response.status()} ${type}`);
  }
  const sw = await request.get(`${PROD}/sw.js`);
  if (sw.status() !== 200 || !(sw.headers()['content-type'] ?? '').includes('javascript')) problems.push(`sw.js: ${sw.status()} ${sw.headers()['content-type']}`);

  let build = '';
  page.on('console', (message) => {
    const match = message.text().match(/ build (\S+)/);
    if (match) build = match[1];
  });
  await page.goto(PROD);
  await page.waitForLoadState('networkidle');
  const text = (await page.locator('#root').innerText().catch(() => '')).trim();
  if (text.length < 10) problems.push('the app painted nothing (blank screen)');

  const expected = process.env.QA_EXPECTED_SHA;
  if (expected && build && build !== 'dev' && !build.startsWith(expected.slice(0, 7)) && !expected.startsWith(build.slice(0, 7))) {
    problems.push(`production runs build ${build.slice(0, 7)}, main is ${expected.slice(0, 7)} (deploy not landed yet?)`);
  }
  if (!build) problems.push('the app printed no build id');

  for (const problem of problems) audit.add('fail', 'prod', problem);
  // Page errors and 5xx from production come in through the audit's listeners; the login screen gets the usual checks.
  await audit.settle();
  await audit.run();
  const failures = await audit.finish();
  expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
});

// 2026-11-11: opening the app from a push often showed Safari's "Response served by service worker has
// redirections". The worker's app shell was index.html; Cloudflare Pages answers /index.html with a 308 to /,
// so when iOS had evicted the precache the worker fell back to the network and handed Safari a redirected
// response for the navigation. The shell is now precached and served as / which never redirects.
test('the service worker serves the app shell from a URL that does not redirect', async ({ request }) => {
  const sw = await (await request.get(`${PROD}/sw.js`)).text();
  const shell = sw.match(/createHandlerBoundToURL\("([^"]*)"\)/)?.[1];
  expect(shell, 'navigation fallback').toBe('/');
  expect(sw).not.toMatch(/url:"index\.html"/);
  const res = await request.get(`${PROD}${shell}`, { maxRedirects: 0 });
  expect(res.status(), 'shell status without following redirects').toBe(200);
});

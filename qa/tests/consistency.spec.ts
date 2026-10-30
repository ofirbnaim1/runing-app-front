import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { PageAudit } from './checks';
import { athlete, authFile } from './qa-env';

// The same number must read the same on every screen: this week's km for Noa, from the API, against the
// athlete's home, the athlete's progress screen and the coach's athletes screen. Read-only.

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
// Screens round to whole or tenth km ("72 ק"מ" for 71.98).
const TOLERANCE_KM = 0.6;
// The coach tile reads "72 /29 ק"מ השבוע" on the phone and "72.0 ק"מ" on desktop: the first number before a "/" or "ק"מ".
const KM = String.raw`(\d+(?:\.\d+)?)\s*(?:\/|ק["״]מ)`;

function tokenOf(who: string) {
  const state = JSON.parse(fs.readFileSync(authFile(who), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  return state.origins.flatMap((o) => o.localStorage).find((item) => item.name === 'runcompare_access_token')!.value;
}

async function weekKmFromApi() {
  const response = await fetch(`${API_URL}/api/athlete/weekly-summary`, { headers: { Authorization: `Bearer ${tokenOf('noa')}` } });
  if (!response.ok) return null;
  const body = (await response.json()) as { distanceKm?: number };
  return typeof body.distanceKm === 'number' ? body.distanceKm : null;
}

function compare(audit: PageAudit, screen: string, expected: number, shown: string | null | undefined) {
  if (shown == null) {
    audit.add('warn', 'numbers-missing', `this week's km not found on ${screen} (API says ${expected.toFixed(2)})`);
  } else if (Math.abs(Number(shown) - expected) > TOLERANCE_KM) {
    audit.add('warn', 'numbers-mismatch', `${screen} shows ${shown} km this week, the API says ${expected.toFixed(2)}`);
  }
}

async function open(page: Page, audit: PageAudit, url: string) {
  await page.goto(url);
  await audit.settle();
  return page.locator('body').innerText();
}

test.describe('athlete screens', () => {
  test.use({ storageState: authFile('noa') });
  test('week km: home and progress match the API', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'consistency-athlete');
    const expected = await weekKmFromApi();
    test.skip(expected == null, 'weekly summary API not reachable');

    const home = await open(page, audit, '/dashboard');
    compare(audit, 'home', expected!, home.match(new RegExp(String.raw`(\d+(?:\.\d+)?)\s*(?:ק["״]מ\s*·\s*תוכננו|מתוך)`))?.[1]);

    await open(page, audit, '/progress');
    const hero = page.getByTestId('progress-hero-km');
    const heroText = (await hero.count()) ? await hero.first().innerText() : '';
    compare(audit, 'progress', expected!, heroText.match(/\d+(?:\.\d+)?/)?.[0]);

    const failures = await audit.finish();
    expect(failures).toEqual([]);
  });
});

test.describe('coach screens', () => {
  test.use({ storageState: authFile('coach') });
  test('week km: coach athletes screen matches the API', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'consistency-coach');
    const expected = await weekKmFromApi();
    test.skip(expected == null, 'weekly summary API not reachable');

    const text = await open(page, audit, '/planning/athletes');
    const name = athlete('noa').name;
    const at = text.indexOf(name);
    compare(audit, 'coach athletes', expected!, at < 0 ? null : text.slice(at, at + 600).match(new RegExp(KM))?.[1]);

    const failures = await audit.finish();
    expect(failures).toEqual([]);
  });
});

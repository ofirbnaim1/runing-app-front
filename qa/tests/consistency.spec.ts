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

// Every pace and best (m:ss, h:mm:ss, ranges) on the paces-and-bests card, without its title or Edit.
async function runnerCardNumbers(page: Page) {
  const card = page.getByTestId('me-runner').or(page.getByTestId('athlete-paces-card'));
  await expect(card).toBeVisible();
  // The athlete's card folds "all training paces"; the coach's table is always open. Order differs, values must not.
  await card.locator('details').evaluateAll((list) => list.forEach((item) => { (item as HTMLDetailsElement).open = true; }));
  return [...new Set((await card.innerText()).match(/\d+:\d{2}(?::\d{2})?/g) ?? [])].sort().join(' ');
}

test.describe('paces and bests', () => {
  // The coach's athlete profile renders the athlete's own card: every number on it must match.
  test('coach athlete profile shows the same paces and bests as the athlete', async ({ browser }, info) => {
    const athletePage = await (await browser.newContext({ storageState: authFile('noa') })).newPage();
    const athleteAudit = new PageAudit(athletePage, info, 'consistency-paces-athlete');
    await open(athletePage, athleteAudit, '/me');
    const mine = await runnerCardNumbers(athletePage);

    const coachPage = await (await browser.newContext({ storageState: authFile('coach') })).newPage();
    const coachAudit = new PageAudit(coachPage, info, 'consistency-paces-coach');
    await open(coachPage, coachAudit, `/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}&tab=profile`);
    await coachPage.getByRole('tab', { name: 'קצבים ושיאים' }).or(coachPage.getByRole('button', { name: 'קצבים ושיאים' })).first().click();
    const coach = await runnerCardNumbers(coachPage);

    expect(mine).not.toBe('');
    expect(coach).toBe(mine);
    expect([...(await athleteAudit.finish()), ...(await coachAudit.finish())]).toEqual([]);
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

// 2026-10-31: "יעד קרוב" read only the old profile goal, so athletes whose goals are races on the calendar showed "—"
// while the reason column named the race. Every row must show the first goal still ahead on that athlete's goals timeline.
test.describe('nearest goal', () => {
  test.use({ storageState: authFile('coach'), viewport: { width: 1440, height: 900 } });
  test('coach athletes table: each nearest goal matches the goals timeline', async ({ page }, info) => {
    const audit = new PageAudit(page, info, 'consistency-nearest-goal');
    await open(page, audit, '/planning/athletes');
    const rows = page.locator('tr[data-athlete-row]');
    const count = await rows.count();
    test.skip(count === 0, 'athletes table not shown');

    for (let i = 0; i < count; i += 1) {
      const row = rows.nth(i);
      const id = await row.getAttribute('data-athlete-row');
      const response = await fetch(`${API_URL}/api/coach/athletes/${encodeURIComponent(id!)}/goals`, { headers: { Authorization: `Bearer ${tokenOf('coach')}` } });
      if (!response.ok) continue;
      const body = (await response.json()) as { items?: { name: string; isPast: boolean; daysUntil: number }[] };
      const nearest = (body.items ?? []).find((goal) => !goal.isPast && goal.daysUntil >= 0);
      const shown = (await row.getByTestId('nearest-goal').innerText()).trim();
      if (nearest && !shown.startsWith(nearest.name.trim())) {
        audit.add('fail', 'nearest-goal-mismatch', `athlete ${id}: table shows "${shown}", nearest goal is "${nearest.name}"`);
      } else if (!nearest && shown !== '—') {
        audit.add('fail', 'nearest-goal-mismatch', `athlete ${id}: table shows "${shown}", no goal ahead`);
      }
    }

    const failures = await audit.finish();
    expect(failures).toEqual([]);
  });
});

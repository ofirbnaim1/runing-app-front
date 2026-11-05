import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { athlete, authFile } from './qa-env';

// 2026-11-05: the coach's Today card showed one race and "+2 more", and only the soonest race could be reached.
// Each race now has its own row: approving the later race leaves the first one waiting. Writes two suggested races
// for Noa ("QA race row ..."), removed after.
const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const noa = athlete('noa');
const FIRST = 'QA race row first';
const SECOND = 'QA race row second';

function session(who: string) {
  const state = JSON.parse(fs.readFileSync(authFile(who), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}`, 'Content-Type': 'application/json' } };
}

async function cleanup() {
  const { headers } = session('noa');
  const list = await (await fetch(`${API_URL}/api/athlete/calendar-events`, { headers })).json() as { items: { eventId: string; title: string }[] };
  for (const item of list.items.filter((entry) => entry.title === FIRST || entry.title === SECOND))
    await fetch(`${API_URL}/api/athlete/calendar-events/${encodeURIComponent(item.eventId)}`, { method: 'DELETE', headers });
}

const dayIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test.use({ storageState: authFile('coach') });
test.afterAll(cleanup);

test('the coach approves the second race and the first stays waiting', async ({ page }) => {
  await cleanup();
  for (const [title, days] of [[FIRST, 40], [SECOND, 70]] as const) {
    const made = await fetch(`${API_URL}/api/athlete/calendar-events`, { method: 'POST', headers: session('noa').headers, body: JSON.stringify({ type: 'race', title, date: dayIn(days), distanceKm: 10, goalTime: '00:50:00' }) });
    expect(made.ok).toBe(true);
  }

  await page.goto('/planning');
  const first = page.locator('[data-race-row]').filter({ hasText: FIRST });
  const second = page.locator('[data-race-row]').filter({ hasText: SECOND });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();

  await second.getByRole('button').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByTestId('calendar-event-name').locator('input')).toHaveValue(SECOND);
  await sheet.getByRole('button', { name: 'אישור המרוץ' }).click();

  await expect(page).toHaveURL(/\/planning/);
  await expect(second).toHaveCount(0);
  // The first race is still waiting, and still opens by itself.
  const card = page.locator('[data-today-row]').filter({ hasText: FIRST });
  await expect(card).toBeVisible();
  // A more urgent reason keeps the race in its row; alone, it uses the card's button.
  const row = page.locator('[data-race-row]').filter({ hasText: FIRST });
  await ((await row.count()) ? row.getByRole('button') : card.locator('button[data-today-action]')).click();
  await expect(page.getByTestId('calendar-event-name').locator('input')).toHaveValue(FIRST);
});

import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { authFile } from './qa-env';

// 2026-11-14: on the board, "השבוע" brought the coach back to this week and also opened an athlete's workout card
// (Chen's) by itself: the address named a workout of another week (a link, or back from a workout page), so its card stayed
// "open" but hidden while the board showed a week without it, and appeared once that week came up.
// Another week now closes the card and the editors. Read only: it names a workout already on this week.
test.use({ storageState: authFile('coach') });

const API_URL = process.env.QA_API_URL ?? 'http://localhost:5080';
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = new Date();
const sunday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
const WEEK = iso(sunday);
const SATURDAY = iso(new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 6));

function ctx() {
  const state = JSON.parse(fs.readFileSync(authFile('coach'), 'utf-8')) as { origins: { localStorage: { name: string; value: string }[] }[] };
  const items = state.origins.flatMap((o) => o.localStorage);
  const read = (name: string) => items.find((item) => item.name === name)?.value ?? '';
  return { headers: { Authorization: `Bearer ${read('runcompare_access_token')}` }, clubId: read('runcompare_planning_club_id') };
}

test('"השבוע" returns to this week without opening a workout card', async ({ page }) => {
  const { headers, clubId } = ctx();
  const query = new URLSearchParams({ clubId, dateFrom: WEEK, dateTo: SATURDAY });
  const response = await fetch(`${API_URL}/api/coach/assignments?${query}`, { headers });
  expect(response.ok, `list ${response.status}`).toBeTruthy();
  const body = await response.json() as { items: { assignedWorkoutId: string; status?: string }[] };
  const one = body.items.find((item) => item.status !== 'cancelled');
  test.skip(!one, 'no workout on this week to open');

  // The address names this week's workout while the board shows next week (a link, or back from a workout page):
  // the card is hidden, since its workout is not on the week shown.
  const next = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + 7);
  await page.goto(`/planning/assignments?week=${iso(next)}&workout=${encodeURIComponent(one!.assignedWorkoutId)}`);
  await page.waitForLoadState('networkidle');
  const card = page.getByTestId('board-workout-card');
  const previous = page.getByRole('button', { name: /השבוע הקודם|Previous week/ }).filter({ visible: true }).first();
  await expect(previous).toBeVisible({ timeout: 20_000 });
  await expect(card).toBeHidden();

  // "השבוע" on the computer; the phone's week row has only the arrows.
  const thisWeek = page.getByRole('button', { name: /^השבוע$|^This week$/ }).filter({ visible: true });
  if (await thisWeek.count()) await thisWeek.first().click();
  else await previous.click();
  await expect(page).toHaveURL(new RegExp(`week=${WEEK}`));
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1_000);
  await expect(card, 'a workout card opened by itself on "השבוע"').toBeHidden();
  await expect(page).not.toHaveURL(/[?&](workout|card)=/);
});

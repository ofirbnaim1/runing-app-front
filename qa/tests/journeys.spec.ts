import { test, expect } from '@playwright/test';
import { PageAudit } from './checks';
import { athlete, authFile, RUN_UNPLANNED } from './qa-env';

// Coach journeys the owner walks by hand every week: Library → builder, the week proposal of every athlete,
// an athlete's execution report and the race plan. Clicks and reads only: nothing is saved or approved, so no
// athlete gets a push. Runs on the phone and on the desktop.

test.use({ storageState: authFile('coach') });

const done = async (audit: PageAudit) => {
  const failures = await audit.finish();
  expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
};

test('library: every type opens, codes follow the naming rule, a row opens the builder', async ({ page }, info) => {
  const audit = new PageAudit(page, info, 'journey-library-builder');
  await page.goto('/planning/templates');
  await audit.settle();
  const types = page.locator('button.g-rl-type');
  const count = await types.count();
  if (!count) audit.add('fail', 'journey', 'the Library shows no workout types');
  const badCodes = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    await types.nth(i).click();
    await page.waitForTimeout(300);
    for (const row of await page.locator('button.g-rl-row').allInnerTexts()) {
      const code = row.split(/\s/)[0];
      // TYPE·block… (workout-naming 2026-10-23): a capital type prefix, never the "OT" fallback.
      if (!/^[A-Z]{2,5}\s?·/.test(code) || /^OT\s?·/.test(code)) badCodes.add(code.slice(0, 40));
    }
  }
  if (badCodes.size) audit.add('warn', 'workout-code', `codes off the TYPE·block rule: ${[...badCodes].slice(0, 6).join(' | ')}`);
  await types.first().click();
  const row = page.locator('button.g-rl-row').first();
  if (await row.count()) {
    await row.click();
    await audit.settle();
    const blocks = await page.locator('.g-structure-block, .g-bb-row-btn').count();
    if (!blocks) audit.add('fail', 'journey', 'opening a Library workout shows no blocks');
  }
  await audit.run();
  await done(audit);
});

test('week proposal: every athlete opens', async ({ page }, info) => {
  test.setTimeout(180_000);
  const audit = new PageAudit(page, info, 'journey-proposal');
  const rows = page.locator('button.flex').filter({ hasText: /בדיקה|ויינברגר/ });
  await page.goto('/planning/proposal');
  await audit.settle();
  const count = await rows.count();
  if (count < 4) audit.add('warn', 'journey', `the proposal lists ${count} of the 4 QA athletes`);
  // Each athlete from a fresh list: on the desktop an open athlete replaces the list.
  for (let i = 0; i < count; i += 1) {
    if (i) {
      await page.goto('/planning/proposal');
      await audit.settle();
    }
    const isNew = (await rows.nth(i).innerText()).includes(athlete('long').name.split(' ')[0]);
    await rows.nth(i).click();
    await audit.settle();
    const text = await page.locator('body').innerText();
    if (/NaN|undefined/.test(text)) audit.add('fail', 'journey', `athlete ${i + 1} in the proposal shows NaN/undefined`);
    // A new athlete with no runs got 2×27 km easy (round 2, R1): a first week stays ≤25 km, every run ≤16 km.
    if (isNew) {
      const total = Number(await page.locator('.g-wp-stats b.g-num').first().innerText().catch(() => '0'));
      const runs = (await page.locator('span.g-num.g-body.whitespace-nowrap').allInnerTexts()).map((km) => parseFloat(km)).filter((km) => !Number.isNaN(km));
      if (total > 25) audit.add('fail', 'journey', `the new athlete's first week proposes ${total} km (max 25)`);
      for (const km of runs.filter((km) => km > 16)) audit.add('fail', 'journey', `the new athlete gets a ${km} km run (max 16)`);
    }
  }
  await audit.run();
  await done(audit);
});

test('athlete execution report opens', async ({ page }, info) => {
  const audit = new PageAudit(page, info, 'journey-execution');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  await audit.settle();
  const perf = page.locator('button.g-seg-option', { hasText: 'ביצועים' });
  if (await perf.count()) {
    await perf.click();
    await audit.settle();
    await audit.run();
  } else audit.add('fail', 'journey', 'no "ביצועים" tab on the athlete');
  await done(audit);
});

test('race plan opens from the athlete header', async ({ page }, info) => {
  test.setTimeout(120_000);
  const audit = new PageAudit(page, info, 'journey-race-plan');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('itay').athleteId)}`);
  await audit.settle();
  const race = page.getByText('מרוץ בדיקה 10K').filter({ visible: true }).first();
  if (await race.count()) {
    await race.click();
    await audit.settle();
    const text = await page.locator('body').innerText();
    if (/NaN|undefined/.test(text)) audit.add('fail', 'journey', 'the race plan shows NaN/undefined');
  } else audit.add('warn', 'journey', 'Itay\'s race next week is not on his page');
  await audit.run();
  await done(audit);
});

// Chen 31.10.2026: her unplanned run was missing from her athlete screen (the history opened on "coach
// workouts" only), and its recorded laps showed no duration on the phone, so 2×15 min could not be read.
test('athlete screen lists an unplanned run without touching the filter', async ({ page }, info) => {
  const audit = new PageAudit(page, info, 'journey-unplanned-listed');
  await page.goto(`/planning/athlete-view?athleteId=${encodeURIComponent(athlete('noa').athleteId)}`);
  await audit.settle();
  const unplanned = page.getByText('לא מתוכנן', { exact: true }).first();
  if (!(await unplanned.count())) audit.add('fail', 'journey', 'no "לא מתוכנן" run listed on the athlete screen by default');
  const source = page.locator('#athlete-workout-source');
  if (await source.count()) {
    const value = await source.inputValue().catch(() => '');
    if (value && value !== 'all') audit.add('fail', 'journey', `the source filter opens on "${value}" instead of every run`);
  }
  await audit.run();
  await done(audit);
});

test('recorded laps of an unplanned run show a duration', async ({ page }, info) => {
  const audit = new PageAudit(page, info, 'journey-laps-duration');
  await page.goto(`/workout/${RUN_UNPLANNED}?athleteEmail=${encodeURIComponent(athlete('noa').email)}`);
  await audit.settle();
  const card = page.getByTestId('activity-detail-section');
  if (!(await card.count())) {
    audit.add('fail', 'journey', 'the unplanned run has no "פרטי הפעילות" card');
  } else {
    const toggle = card.locator('button[aria-controls="activity-detail-body"]');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await audit.settle();
    const laps = card.getByTestId('recorded-laps-table');
    if (await laps.count()) {
      const header = laps.locator('th', { hasText: 'משך' });
      if (!(await header.count()) || !(await header.first().isVisible())) audit.add('fail', 'journey', 'recorded laps hide the duration column');
    }
  }
  await audit.run();
  await done(audit);
});

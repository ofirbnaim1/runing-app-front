import { test, expect } from '@playwright/test';
import { PageAudit } from './checks';
import { authFile } from './qa-env';

// The hours that broke screens before: Saturday night (the week turns over on Sunday), the first minutes of a
// month, the last minutes of one (the month calendar ran backwards, 2026-10-30). The browser clock is moved;
// the QA backend keeps the real time, so the data is "this week" while the screen thinks it is that moment.
// Read-only.

const HEBREW_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

// Israel time; kept inside the 60-day session so the stored login still works.
function moments() {
  const now = new Date();
  const saturday = new Date(now);
  saturday.setDate(now.getDate() + ((6 - now.getDay() + 7) % 7));
  const iso = (d: Date) => d.toLocaleDateString('en-CA');
  const firstOfNext = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const lastOfThis = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return [
    { name: 'saturday-night', at: `${iso(saturday)}T23:30:00+02:00` },
    { name: 'month-start', at: `${iso(firstOfNext)}T00:10:00+02:00` },
    { name: 'month-end', at: `${iso(lastOfThis)}T23:50:00+02:00` },
  ];
}

const SCREENS = [
  { who: 'noa', path: '/dashboard', month: false },
  { who: 'noa', path: '/workouts', month: true },
  { who: 'noa', path: '/progress', month: false },
  { who: 'coach', path: '/planning', month: false },
  { who: 'coach', path: '/planning/assignments', month: false },
];

for (const moment of moments()) {
  for (const screen of SCREENS) {
    test.describe(`${moment.name} ${screen.who}`, () => {
      test.use({ storageState: authFile(screen.who) });
      test(`${moment.name} ${screen.path}`, async ({ page }, info) => {
        const audit = new PageAudit(page, info, `clock-${moment.name}${screen.path.replaceAll('/', '-')}`);
        await page.clock.install({ time: new Date(moment.at) });
        await page.goto(screen.path);
        await audit.settle();
        await audit.run();
        if (screen.month) {
          const month = HEBREW_MONTHS[new Date(moment.at).getMonth()];
          const before = await page.locator('body').innerText();
          if (!before.includes(month)) audit.add('warn', 'clock', `on ${moment.at} the calendar does not show "${month}"`);
          // The calendar must stay on its month, not page by itself (the runaway of 2026-10-30).
          await page.clock.runFor(5_000);
          await page.waitForTimeout(1_000);
          const after = await page.locator('body').innerText();
          const shown = (text: string) => HEBREW_MONTHS.filter((m) => text.includes(m)).join(',');
          if (shown(before) !== shown(after)) audit.add('fail', 'clock', `calendar moved by itself: ${shown(before)} → ${shown(after)}`);
        }
        const failures = await audit.finish();
        expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
      });
    });
  }
}

import { test, expect } from '@playwright/test';
import { PageAudit } from './checks';
import { authFile, SCREENS } from './qa-env';

for (const screen of SCREENS) {
  test.describe(screen.who, () => {
    test.use({ storageState: authFile(screen.who) });

    test(screen.name, async ({ page }, info) => {
      const audit = new PageAudit(page, info, screen.name);
      await page.goto(screen.path);
      await audit.settle();
      // Login, onboarding or a health-declaration gate in front of the screen means nothing behind it was audited.
      const landed = new URL(page.url()).pathname;
      if (landed !== screen.path.split('?')[0]) audit.add('fail', 'redirect', `opened ${screen.path} but landed on ${landed}`);
      await audit.run();
      await audit.compareBaseline();
      const failures = await audit.finish();
      expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
    });
  });
}

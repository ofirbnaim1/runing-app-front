import { test, expect } from '@playwright/test';
import { PageAudit } from './checks';
import { authFile, RUN_WITH_PLAN, RUN_UNPLANNED } from './qa-env';

// Every screen a user reaches without typing anything. Each is opened, left to settle, then audited.
const SCREENS: { who: string; name: string; path: string }[] = [
  { who: 'noa', name: 'athlete-home', path: '/dashboard' },
  { who: 'noa', name: 'athlete-workouts', path: '/workouts' },
  { who: 'noa', name: 'athlete-run-planned', path: `/workout/${RUN_WITH_PLAN}` },
  { who: 'noa', name: 'athlete-run-unplanned', path: `/workout/${RUN_UNPLANNED}` },
  { who: 'noa', name: 'athlete-progress', path: '/progress' },
  { who: 'noa', name: 'athlete-compare', path: '/compare' },
  { who: 'noa', name: 'athlete-messages', path: '/messages' },
  { who: 'maya', name: 'athlete-no-garmin-home', path: '/dashboard' },
  { who: 'maya', name: 'athlete-no-garmin-workouts', path: '/workouts' },
  { who: 'coach', name: 'coach-board', path: '/planning' },
  { who: 'coach', name: 'coach-assign', path: '/planning/assign' },
  { who: 'coach', name: 'coach-assignments', path: '/planning/assignments' },
  { who: 'coach', name: 'coach-athlete-view', path: '/planning/athlete-view' },
  { who: 'coach', name: 'coach-athletes', path: '/planning/athletes' },
  { who: 'coach', name: 'coach-conversations', path: '/planning/conversations' },
  { who: 'coach', name: 'coach-proposal', path: '/planning/proposal' },
  { who: 'coach', name: 'coach-race-calculator', path: '/planning/race-calculator' },
  { who: 'coach', name: 'coach-race-forecasts', path: '/planning/race-forecasts' },
  { who: 'coach', name: 'coach-library', path: '/planning/templates' },
];

for (const screen of SCREENS) {
  test.describe(screen.who, () => {
    test.use({ storageState: authFile(screen.who) });

    test(screen.name, async ({ page }, info) => {
      const audit = new PageAudit(page, info, screen.name);
      await page.goto(screen.path);
      await audit.settle();
      // Login, onboarding or a health-declaration gate in front of the screen means nothing behind it was audited.
      const landed = new URL(page.url()).pathname;
      if (landed !== screen.path) audit.add('fail', 'redirect', `opened ${screen.path} but landed on ${landed}`);
      await audit.run();
      await audit.compareBaseline();
      const failures = await audit.finish();
      expect(failures, failures.map((f) => `${f.rule}: ${f.detail}`).join('\n')).toEqual([]);
    });
  });
}

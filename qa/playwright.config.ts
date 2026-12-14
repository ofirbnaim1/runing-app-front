import { defineConfig, devices } from '@playwright/test';

// RunCompare QA agent. Runs the app from this checkout against the local QA backend
// (running-app-lambda-aws: scripts/qa/run_qa_backend.py on :5080, QA_ DynamoDB tables only).
// QA_PORT lets a second checkout run beside one already serving 5175.
const PORT = Number(process.env.QA_PORT ?? 5175);

export default defineConfig({
  testDir: './tests',
  outputDir: './results/artifacts',
  // Approved first-screen pictures, kept in git; `npm run baseline` refreshes them.
  snapshotPathTemplate: '{testDir}/../baselines/{arg}{ext}',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 4,
  reporter: [['list'], ['json', { outputFile: './results/run.json' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/, use: { ...devices['Desktop Chrome'] } },
    // Production after a deploy, read-only (no login, no writes): `npx playwright test --project=prod`.
    { name: 'prod', testMatch: /prod\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'phone',
      dependencies: ['setup'],
      testIgnore: /prod\.spec\.ts/,
      // iPhone size and touch on Chromium: Playwright's WebKit on Windows does not paint backdrop blur,
      // so every milky glass surface looked see-through (false findings on 2026-10-30).
      use: { ...devices['iPhone 15'], defaultBrowserType: 'chromium', viewport: { width: 390, height: 844 } },
    },
    {
      name: 'desktop',
      dependencies: ['setup'],
      testIgnore: /prod\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      // The iPhone's own engine, only for checks of how text is drawn: Safari broke the chart labels that Chromium drew
      // right ("מקט5" over "ע", 2026-12-02).
      // Desktop width: the seeded run's columns are wide enough there for two-line labels.
      name: 'webkit',
      dependencies: ['setup'],
      // Also the reading of a Garmin export: Safari's DecompressionStream was 300 times slower than
      // Chromium's and the owner's real export never finished on his iPhone (2026-12-14).
      testMatch: /(column-label-lines|past-runs-real-export)\.spec\.ts/,
      use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    cwd: '..',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { VITE_API_URL: process.env.QA_API_URL ?? 'http://localhost:5080' },
  },
});

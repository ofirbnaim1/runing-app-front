import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

// VDOT is a coach concept. The athlete Profile shows training paces only.

test('the athlete training section never reads or prints VDOT', () => {
  const section = read('src/app/components/profile/TrainingProfileSection.tsx');
  assert.doesNotMatch(section, /vdot/i);
  assert.match(section, /mapPaceTableForDisplay/);
});

test('the athlete Profile has no VDOT tile and keeps goal and max HR', () => {
  const profile = read('src/app/screens/Profile.tsx');
  assert.doesNotMatch(profile, /vdot/i);
  assert.match(profile, /t\('Goal'\)/);
  assert.match(profile, /t\('Max HR'\)/);
});

test('the race calculator is routed for coaches only and VDOT stays in coach screens', () => {
  const routes = read('src/app/routes.tsx');
  assert.match(routes, /path: "\/planning\/race-calculator",\s*element: <CoachRoute><PlanningRaceCalculator \/><\/CoachRoute>/);
  assert.match(read('src/app/components/coach/CoachAthleteInsights.tsx'), /formatVdotValue/);
  assert.match(read('src/app/api/race-calculator.ts'), /\/api\/coach\/tools\/race-calculator/);
});

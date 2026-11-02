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

test('the athlete You screen has no VDOT, shows goals as a timeline and keeps max HR editable', () => {
  for (const file of ['src/app/screens/Me.tsx', 'src/app/components/me/MeSections.tsx', 'src/app/components/me/ProfileEditor.tsx', 'src/app/utils/me.ts']) {
    assert.doesNotMatch(read(file), /vdot/i, file);
  }
  assert.match(read('src/app/screens/Me.tsx'), /<GoalsTimelineCard/);
  assert.match(read('src/app/components/profile/AthleteProfileEditorSections.tsx'), /t\('Max HR'\)/);
});

test('the race calculator is routed for coaches only and VDOT stays in coach screens', () => {
  const routes = read('src/app/routes.tsx');
  assert.match(routes, /path: "\/planning\/race-calculator",\s*element: <CoachRoute><PlanningRaceCalculator \/><\/CoachRoute>/);
  assert.match(read('src/app/components/coach/athlete-view/AthletePacesCard.tsx'), /formatVdotValue/);
  assert.match(read('src/app/api/race-calculator.ts'), /\/api\/coach\/tools\/race-calculator/);
});

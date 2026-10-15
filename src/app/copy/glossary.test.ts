import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { findRetiredTerms, GLOSSARY, RETIRED_TERMS } from './glossary.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');
// Comments may still name old screens; only code and copy count.
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const GLOSSARY_SCREENS = [
  'src/app/screens/ClubMembers.tsx',
  'src/app/screens/GroupsAndClub.tsx',
  'src/app/screens/PlanningGroups.tsx',
  'src/app/screens/PlanningTemplates.tsx',
  'src/app/screens/PlanningPlannedWorkouts.tsx',
  'src/app/screens/OwnerDashboard.tsx',
  'src/app/screens/ScheduledWorkoutDetails.tsx',
  'src/app/screens/GarminLoading.tsx',
  'src/app/screens/GarminSuccess.tsx',
  'src/app/screens/GarminError.tsx',
  'src/app/screens/Login.tsx',
  'src/app/navigation/primaryNavigation.ts',
  'src/app/components/planning/ScheduleWorkoutDialog.tsx',
  'src/app/components/planning/BasicWorkoutStepEditor.tsx',
  'src/app/components/planning/assignment-row-link.ts',
  'src/app/components/planning/workout-preview.ts',
];

test('every glossary word is in sentence case', () => {
  for (const value of Object.values(GLOSSARY)) {
    assert.match(value, /^[A-Z][a-z]*( [a-z]+)*$/, value);
  }
  assert.equal(GLOSSARY.today, 'Today');
  assert.equal(GLOSSARY.library, 'Library');
  assert.equal(GLOSSARY.scheduledWorkouts, 'Scheduled workouts');
  assert.equal(GLOSSARY.signOut, 'Sign out');
  assert.equal(GLOSSARY.duration, 'Duration');
});

test('retired names map to a glossary word and are found in text', () => {
  const words = new Set<string>(Object.values(GLOSSARY));
  for (const [retired, replacement] of Object.entries(RETIRED_TERMS)) {
    assert.ok(words.has(replacement), retired);
  }
  assert.deepEqual(findRetiredTerms('Open Athletes Management'), ['Athletes Management']);
  assert.deepEqual(findRetiredTerms('Back to Library'), []);
});

test('the glossary screens no longer show retired names', () => {
  for (const file of GLOSSARY_SCREENS) {
    assert.deepEqual(findRetiredTerms(withoutComments(read(file))), [], file);
  }
});

test('the coach nav, Back labels and stat tiles use the glossary', () => {
  const nav = read('src/app/navigation/primaryNavigation.ts');
  assert.match(nav, /key: 'schedule', label: GLOSSARY\.schedule, title: GLOSSARY\.scheduledWorkouts/);
  assert.match(nav, /key: 'library', label: GLOSSARY\.library/);

  const scheduled = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  assert.match(scheduled, /\{ to: '\/planning\/athlete-view', label: GLOSSARY\.athlete \}/);
  assert.match(scheduled, /label=\{t\(GLOSSARY\.duration\)\}/);
  assert.doesNotMatch(scheduled, /label="Time"/);

<<<<<<< HEAD
  assert.match(read('src/app/screens/PlanningTemplates.tsx'), /title=\{t\(GLOSSARY\.library\)\}/);
  assert.match(read('src/app/screens/GroupsAndClub.tsx'), /label: GLOSSARY\.groups/);
=======
  assert.match(read('src/app/screens/PlanningTemplates.tsx'), /title=\{GLOSSARY\.library\}/);
  assert.match(read('src/app/screens/GroupsAndClub.tsx'), /label: t\(GLOSSARY\.groups\)/);
>>>>>>> feat/i18n-c
});

test('titles and buttons on the glossary screens are in sentence case', () => {
  const planned = read('src/app/screens/PlanningPlannedWorkouts.tsx');
<<<<<<< HEAD
  assert.match(planned, /title=\{t\('Planned workouts'\)\}/);
  assert.match(planned, /<DialogTitle>\{t\('Planned workout preview'\)\}<\/DialogTitle>/);
  assert.match(read('src/app/screens/OwnerDashboard.tsx'), /title="Owner dashboard"/);
=======
  assert.match(planned, /title="Planned workouts"/);
  assert.match(planned, /<DialogTitle>Planned workout preview<\/DialogTitle>/);
  assert.match(read('src/app/screens/OwnerDashboard.tsx'), /title=\{t\('Owner dashboard'\)\}/);
>>>>>>> feat/i18n-c
  assert.doesNotMatch(read('src/app/components/planning/workout-preview.ts'), /Lap Button Press/);
  assert.doesNotMatch(read('src/app/screens/GarminSuccess.tsx'), /Workout Analysis|Progress Tracking/);
});

test('people never see developer notes', () => {
  const sources = GLOSSARY_SCREENS.map((file) => withoutComments(read(file))).join('\n');
  assert.doesNotMatch(sources, /Owner-only workflow/);
  assert.doesNotMatch(sources, /copied by the backend/);
  assert.doesNotMatch(sources, /backend compatibility/);
  assert.doesNotMatch(sources, /Establishing secure connection|Verifying Garmin authorization/);
});

test('API errors keep the request ID out of the message', () => {
  const client = read('src/app/api/client.ts');
  assert.doesNotMatch(client, /REQUEST_ID_LABEL|withRequestId/);
  assert.match(client, /export type ApiError = Error & \{ requestId\?: string \};/);
  assert.match(client, /error\.requestId = trimmedRequestId;/);
  assert.match(client, /console\.warn\(`\[api\] \$\{error\.message\} \(request ID: \$\{trimmedRequestId\}\)`\);/);
  assert.match(client, /return createApiError\(buildSafeErrorMessage\(status, backendMessage\), requestId\);/);
  assert.doesNotMatch(client, /'Validation failed\.'|'Request conflict\.'|'Requested resource was not found\.'/);
});

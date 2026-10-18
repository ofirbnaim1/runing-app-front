import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The coach finds the athlete's conversation, and page titles are never shaved at the screen edge.

const read = (path: string) => readFileSync(path, 'utf8');

test('a new athlete message leads the coach to the workout conversation', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');
  const card = read('src/app/components/coach/CoachUnreadThreads.tsx');
  const section = read('src/app/components/workouts/WorkoutThreadSection.tsx');
  assert.match(card, /fetchUnreadWorkoutThreads\(athleteEmail\)/);
  assert.match(card, /autoOpenSingle && next\.length === 1/);
  // The athlete view loads the unread threads itself (they feed the Conversations tab and its count).
  assert.match(view, /fetchUnreadWorkoutThreads\(selectedAthleteEmail\)/);
  assert.match(view, /focusConversation && items\.length === 1/);
  assert.match(view, /<AthleteConversationsTab/);
  assert.match(view, /searchParams\.get\('focus'\) === 'conversation'/);
  assert.match(section, /scrollIntoView/);
});

test('the thread and the composer are not hidden from owner or admin: everyone but the athlete is the coach side', () => {
  const section = read('src/app/components/workouts/WorkoutThreadSection.tsx');
  assert.match(section, /=== 'athlete' \? 'athlete' : 'coach'/);
});

test('page top room lives in the shared pt-safe class, not in a class it overrides', () => {
  const css = read('src/styles/index.css');
  assert.match(css, /\.pt-safe \{\s*padding-top: calc\(env\(safe-area-inset-top\) \+ 1\.5rem\);/);
  assert.match(css, /@media \(min-width: 1024px\) \{\s*\.pt-safe \{\s*padding-top: 0;/);
});

test('Hebrew titles use natural letter spacing', () => {
  const glass = read('src/styles/glass.css');
  assert.match(glass, /:lang\(he\)\) :is\(\.g-h1, \.g-h2, \.g-h3\) \{\s*letter-spacing: 0;/);
});

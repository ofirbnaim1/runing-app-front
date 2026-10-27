import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the workout conversation is one card: its title opens the chat inside it, no second titled card', () => {
  const screen = readFileSync('src/app/screens/ScheduledWorkoutDetails.tsx', 'utf8');
  assert.match(screen, /<GlassCard as="section" id=\{WORKOUT_THREAD_ID\}[^>]*data-testid="thread-disclosure">/);
  assert.match(screen, /<WorkoutThreadSection embedded kind="assignment"/);
  assert.doesNotMatch(screen, /<GlassCard padding="sm" className="min-w-0 lg:hidden">/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the workout conversation is one card, always open, no second titled card and no tap to open it', () => {
  const screen = readFileSync('src/app/screens/ScheduledWorkoutDetails.tsx', 'utf8');
  assert.match(screen, /<GlassCard as="section" id=\{WORKOUT_THREAD_ID\}[^>]*data-testid="thread-card">/);
  assert.doesNotMatch(screen, /threadOpen|aria-controls="workout-thread-panel"/);
  assert.match(screen, /<WorkoutThreadSection embedded kind="assignment"/);
  assert.doesNotMatch(screen, /<GlassCard padding="sm" className="min-w-0 lg:hidden">/);
});

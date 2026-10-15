import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHomeInsight } from './homeInsight.ts';

test('the factual first sentence of the dashboard insight is kept', () => {
  assert.equal(
    buildHomeInsight({ headline: 'Pace is improving', body: 'Your average pace is faster than last week while keeping 23.4 km of volume.' }),
    'Your average pace is faster than last week while keeping 23.4 km of volume.',
  );
});

test('filler clauses and follow-up sentences are dropped', () => {
  assert.equal(
    buildHomeInsight({ headline: 'Volume is building', body: 'You covered more distance than last week, which is a solid base for future comparisons.' }),
    'You covered more distance than last week.',
  );
  assert.equal(
    buildHomeInsight({ headline: 'Consistency first', body: 'You logged 3 runs in the selected period. Keep stacking consistent weeks.' }),
    'You logged 3 runs this week.',
  );
});

test('the placeholder before the first run, empty text and promotional copy show nothing', () => {
  assert.equal(buildHomeInsight({ headline: 'No workouts yet', body: 'Complete your first run to unlock dashboard insights.' }), null);
  assert.equal(buildHomeInsight({ headline: 'Something new', body: 'Unlock more insights with a run.' }), null);
  assert.equal(buildHomeInsight({ headline: '', body: '   ' }), null);
  assert.equal(buildHomeInsight(null), null);
  assert.equal(buildHomeInsight(undefined), null);
});

test('a sentence without a full stop gets one', () => {
  assert.equal(buildHomeInsight({ headline: 'x', body: 'Two long runs this week' }), 'Two long runs this week.');
});

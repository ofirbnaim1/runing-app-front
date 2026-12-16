import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// 2026-12-16 (owner, option B): on the phone the week band of "ריצות לפי שבוע" sticks under the top bar while its
// week scrolls by. overflow-x-hidden on the page makes it a scroll box and the band stops sticking; clip does not.
test('the athlete page clips sideways without becoming a scroll box, so the week band sticks', () => {
  const source = readFileSync(new URL('./PlanningAthleteView.tsx', import.meta.url), 'utf8');
  assert.match(source, /g-page-stack flex w-full min-w-0 flex-col overflow-x-clip/);
  assert.doesNotMatch(source, /g-page-stack[^"]*overflow-x-hidden/);
});

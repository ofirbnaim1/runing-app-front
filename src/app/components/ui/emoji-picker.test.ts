import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COMPOSER_EMOJI, insertAtCursor } from './emoji.ts';

test('an emoji goes in at the cursor and the cursor lands after it', () => {
  assert.deepEqual(insertAtCursor('שבוע טוב', '🔥', { start: 4, end: 4 }, 500), { next: 'שבוע🔥 טוב', caret: 6 });
});

test('a selection is replaced, and a field never focused takes it at the end', () => {
  assert.deepEqual(insertAtCursor('abcdef', '👍', { start: 1, end: 4 }, 500), { next: 'a👍ef', caret: 3 });
  assert.deepEqual(insertAtCursor('abc', '💪', {}, 500), { next: 'abc💪', caret: 5 });
});

test('the field limit still holds', () => {
  assert.equal(insertAtCursor('x'.repeat(499), '🎉', {}, 500).next.length, 500);
});

// 2026-12-19 (owner): "תוסיף לי אייקונים בחלון של תכנית האימונים מוכנה" — both boxes of the plan-ready window get
// the chat's own picker (one list, one component), not a second copy.
test('the plan-ready window and the chat share one emoji picker', () => {
  const composer = readFileSync(new URL('../coach-board/PlanReadyComposer.tsx', import.meta.url), 'utf8');
  const thread = readFileSync(new URL('../workouts/WorkoutThread.tsx', import.meta.url), 'utf8');
  for (const source of [composer, thread]) assert.match(source, /from '\.\.\/ui\/emoji-picker'/);
  assert.doesNotMatch(thread, /const COMPOSER_EMOJI/);
  assert.equal((composer.match(/<EmojiTextarea/g) ?? []).length, 2);
  assert.ok(COMPOSER_EMOJI.includes('🔥'));
});

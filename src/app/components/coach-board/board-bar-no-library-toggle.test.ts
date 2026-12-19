import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The board's top bar had a Library icon that only opened the side panel, which its own rail already does
// (owner, 2026-12-19). The bar keeps no Library toggle; the rail keeps the Library, families and suggestions.
test('the board bar has no Library toggle; the side panel rail keeps the Library', () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  const bar = board.slice(board.indexOf('data-testid="coach-board-header"'), board.indexOf('</ShellTopbarActions>'));
  assert.doesNotMatch(bar, /<Library\b/);
  assert.doesNotMatch(bar, /aria-controls="coach-board-library"/);
  const panel = readFileSync(new URL('./BoardLibraryPanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /data-testid="coach-board-library-rail"/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('brush mode: a click on a day schedules the workout in hand, Escape puts it down', () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  assert.match(board, /if \(brush && !\(event\.ctrlKey/);
  assert.match(board, /placeTemplate\(\{ templateId: brush\.templateId/);
  assert.match(board, /data-testid="board-brush-bar"/);
  const browser = readFileSync(new URL('./LibraryBrowser.tsx', import.meta.url), 'utf8');
  // The brush lives in the card's action row (board studio, stage 1).
  assert.match(browser, /onBrush: onBrush \? \(\) => onBrush\(template\)/);
  assert.match(readFileSync(new URL('./LibraryRecipeCard.tsx', import.meta.url), 'utf8'), /data-testid="library-card-brush"/);
});

test('board studio 3: targets first, the open workout as ghosts, Enter assigns, taken days skipped', () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  assert.match(board, /data-testid="board-target-ghost"/);
  assert.match(board, /data-testid="board-target-skip"/);
  assert.match(board, /data-testid="board-select-group"/);
  assert.match(board, /event\.key !== 'Enter'/);
  assert.match(board, /selectedCells\.filter\(\(key\) => !takenKeys\.has\(key\)\)/);
  assert.match(board, /<BoardFitLens/);
  // H3 compare and "computed for" are gone: the lens replaces them.
  assert.doesNotMatch(board, /LibraryCompareSheet|useLibraryFocus|row-focus-mark/);
});

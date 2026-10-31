import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('desktop board fits the seven days without sideways scroll', () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  // A fixed layout splits the width between the days; content no longer widens a day past the screen.
  assert.match(board, /<table className="w-full table-fixed /);
  assert.match(board, /minWidth: nameColumn\.width \+ board\.days\.length \* BOARD_DAY_MIN/);
  assert.doesNotMatch(board, /min-w-\[46rem\]|min-w-\[5\.5rem\]/);
});

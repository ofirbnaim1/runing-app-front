import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// 2026-12-18, the coach: "the lens that opens at the bottom of the board, I don't need it any more. Remove it."
test('the board has no fit lens under it; the workout card keeps its per-athlete table', () => {
  const board = read('./CoachBoard.tsx');
  assert.doesNotMatch(board, /<BoardFitLens|useLensSize|lensPick/);
  assert.match(board, /planTable=\{cardChip \? planTableFor\(cardChip\) : null\}/);
  const lens = read('./BoardFitLens.tsx');
  assert.doesNotMatch(lens, /export function BoardFitLens|export function useLensSize/);
  assert.match(lens, /export function PlanTable/);
  assert.match(lens, /export function ActualTable/);
});

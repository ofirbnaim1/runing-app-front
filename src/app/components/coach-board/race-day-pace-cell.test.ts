import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// 2026-11-28: on the phone the race-day plan cut the pace to "4:4" — km and pace shared the row evenly and the
// input's 14px side padding left no room. The pace column keeps a floor wide enough for "4:43" and both inputs
// use a slim side padding; the fixed columns stay narrow so the ✕ still fits a 340px row (checked on a built page).
const source = readFileSync(new URL('./RaceDayParts.tsx', import.meta.url), 'utf8');

test('the race-day pace input is wide enough for a full pace', () => {
  assert.match(source, /grid-cols-\[auto_minmax\(2\.5rem,2fr\)_minmax\(3\.25rem,3fr\)_auto_auto_2rem\]/);
  const pace = source.slice(source.lastIndexOf('<input', source.indexOf('value={row.pace}')), source.indexOf('value={row.pace}'));
  const km = source.slice(source.lastIndexOf('<input', source.indexOf('value={row.km}')), source.indexOf('value={row.km}'));
  for (const input of [pace, km]) assert.match(input, /\bpx-1\.5\b/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The panel opens on the Library tab, so a board that passes it no workouts crashed on desktop (2026-11-05).
test('the board gives its side panel the workouts and folders of the Library', () => {
  const source = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  const call = source.slice(source.indexOf('<BoardLibraryPanel'));
  const props = call.slice(0, call.indexOf('/>'));
  assert.match(props, /templates=\{familyTemplates\}/);
  assert.match(props, /folders=\{folders\}/);
});

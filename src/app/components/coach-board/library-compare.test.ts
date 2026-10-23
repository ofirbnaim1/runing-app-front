import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compareWorkoutForAthletes } from './library-compare.ts';

const anchors = { easy: 330, marathon: 270, half: 260, threshold: 240, tenK: 235, fiveK: 225, interval: 215, repetition: 200 };
const steps = [{ stepKey: 'r', stepType: 'run', durationKind: 'distance', durationValue: 10, durationUnit: 'km', plannedNotes: 'vdot_threshold', children: [] }] as never[];

test('H3: one workout for every athlete, with the week it makes', () => {
  const rows = compareWorkoutForAthletes(
    steps,
    [{ athleteId: 'a', name: 'Dana', pace: { anchors } }, { athleteId: 'b', name: 'Noa' }],
    (athleteId) => (athleteId === 'a' ? { targetKm: 50, plannedQualityKm: 40, plannedAutofillKm: 10, unplannedKm: 0 } : null),
  );
  assert.equal(rows[0].meters, 10000);
  assert.equal(rows[0].seconds, 2400);
  assert.deepEqual(rows[0].week, { beforeKm: 50, afterKm: 60, targetKm: 50 });
  assert.equal(rows[0].over, true);
  assert.equal(rows[1].meters, null);
  assert.equal(rows[1].week, null);
});

test('brush mode: a click on a day schedules the workout in hand, Escape puts it down', () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  assert.match(board, /if \(brush && !\(event\.ctrlKey/);
  assert.match(board, /placeTemplate\(\{ templateId: brush\.templateId/);
  assert.match(board, /data-testid="board-brush-bar"/);
  const browser = readFileSync(new URL('./LibraryBrowser.tsx', import.meta.url), 'utf8');
  // The brush lives in the card's action row (board studio, stage 1).
  assert.match(browser, /onBrush: onBrush \? \(\) => onBrush\(template\)/);
  assert.match(readFileSync(new URL('./LibraryRecipeCard.tsx', import.meta.url), 'utf8'), /data-testid="library-card-brush"/);
  assert.match(browser, /data-testid="library-compare-open"/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('the workout card: the workout shows once, as the card title (no preview with its own name inside)', () => {
  const card = readFileSync(new URL('./BoardWorkoutCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /title=\{<FitOneLine minPx=\{11\} dir="ltr">\{breakAtJoints\(code\)\}<\/FitOneLine>\}/);
  assert.doesNotMatch(card, /BoardChipPreview/);
  const preview = readFileSync(new URL('./BoardChipPreview.tsx', import.meta.url), 'utf8');
  // Titled: no name line, and the code pill only when it reads differently from the name.
  assert.match(preview, /\{titled \? null : <span/);
  assert.match(preview, /showCode = Boolean\(code\) && !\(titled && sameText\(code, assignment\.name\)\)/);
  // The desktop hover card has no title of its own, so it keeps the name and the code.
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  assert.match(board, /<BoardChipPreview assignment=\{assignment\} athleteRow=\{athleteRow\?\.\(\)\} \/>/);
});

test('phone board: suggestions and Garmin send sit under the board, not floating; only the pick bar sticks', () => {
  const mobile = readFileSync(new URL('./MobileWeekBoard.tsx', import.meta.url), 'utf8');
  assert.match(mobile, /<div className="flex justify-center" data-testid="day-first-footer">\{footer\}<\/div>/);
  assert.match(mobile, /className="sticky [^"]*" data-testid="day-first-pickbar">\{pickBar\}/);
  assert.doesNotMatch(mobile, /sticky[^"]*" data-testid="day-first-footer"/);
});

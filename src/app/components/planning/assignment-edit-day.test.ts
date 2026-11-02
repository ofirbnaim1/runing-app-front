import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const editor = readFileSync(new URL('./AssignmentContentEditor.tsx', import.meta.url), 'utf8');
const athleteView = readFileSync(new URL('../../screens/PlanningAthleteView.tsx', import.meta.url), 'utf8');

test('the per-athlete editor also edits the workout day', () => {
  assert.match(editor, /<DayPicker[\s\S]*label=\{t\('Workout day'\)\}/);
  // The day moves only when it changed, after the content save.
  assert.match(editor, /date !== originalDate[\s\S]*rescheduleAssignment\(assignment\.assignedWorkoutId/);
});

test('the old group overview is gone: ?view=group goes to the Athletes groups tab', () => {
  assert.doesNotMatch(athleteView, /group-preview-edit/);
  assert.match(athleteView, /<Navigate to="\/planning\/athletes\?tab=groups" replace \/>/);
});

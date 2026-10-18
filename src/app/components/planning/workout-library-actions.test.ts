import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hasPersistedWorkoutId, workoutActionRowKey } from './workout-library-actions.ts';

const templateSource = readFileSync(
  new URL('./LibraryWorkoutCard.tsx', import.meta.url),
  'utf8',
);

test('normal, repeat, legacy pace intensity, and VDOT rows retain stable action keys', () => {
  const shapes = [
    { id: 'normal', steps: [] },
    { id: 'repeat', steps: [{ stepType: 'repeat', children: [] }] },
    { id: 'legacy', steps: [{ plannedNotes: 'pace_intensity:80' }] },
    { id: 'vdot', steps: [{ plannedNotes: 'vdot_threshold' }] },
  ];

  assert.deepEqual(
    shapes.map((shape, index) => workoutActionRowKey('planned', shape.id, '', index)),
    ['planned:normal', 'planned:repeat', 'planned:legacy', 'planned:vdot'],
  );
});

test('legacy rows with missing IDs still receive distinct row-specific menu keys', () => {
  const first = workoutActionRowKey('planned', null, '2020-01-01T00:00:00Z', 0);
  const second = workoutActionRowKey('planned', undefined, '2020-01-01T00:00:00Z', 1);

  assert.notEqual(first, second);
  assert.equal(hasPersistedWorkoutId(null), false);
  assert.equal(hasPersistedWorkoutId('  '), false);
});

test('template menu is controlled per row and keeps current actions', () => {
  for (const label of ['Edit', 'Move to folder', 'Duplicate', 'Delete']) {
    assert.ok(templateSource.includes(label));
  }
});

test('the menu trigger is a keyboard-accessible button and does not bubble row activation', () => {
  assert.match(templateSource, /type="button"/);
  assert.match(templateSource, /onPointerDown=\{\(event\) => event\.stopPropagation\(\)\}/);
  assert.match(templateSource, /onClick=\{\(event\) => event\.stopPropagation\(\)\}/);
});

test('missing optional persisted IDs disable dependent actions without disabling the menu', () => {
  assert.match(templateSource, /disabled=\{!actionsEnabled\}/);
  const templateTrigger = templateSource.match(/<DropdownMenuTrigger[^]*?<\/DropdownMenuTrigger>/)?.[0] ?? '';
  assert.doesNotMatch(templateTrigger, /disabled=/);
});

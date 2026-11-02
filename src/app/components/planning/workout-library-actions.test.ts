import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hasPersistedWorkoutId, workoutActionRowKey } from './workout-library-actions.ts';

const templateSource = readFileSync(
  new URL('./LibraryRailBrowser.tsx', import.meta.url),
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

test('the rail row menu keeps duplicate, move and delete for saved workouts', () => {
  for (const label of ['Duplicate', 'Move to folder', 'Delete']) {
    assert.ok(templateSource.includes(`t('${label}')`));
  }
  const trigger = templateSource.match(/<DropdownMenuTrigger[^]*?<\/DropdownMenuTrigger>/)?.[0] ?? '';
  assert.match(trigger, /type="button"/);
  assert.doesNotMatch(trigger, /disabled=/);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hasPersistedWorkoutId, workoutActionRowKey } from './workout-library-actions.ts';

const plannedSource = readFileSync(
  new URL('../../screens/PlanningPlannedWorkouts.tsx', import.meta.url),
  'utf8',
);
const templateSource = readFileSync(
  new URL('../../screens/PlanningTemplates.tsx', import.meta.url),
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

test('planned workout menu is controlled per row and keeps current actions', () => {
  assert.match(plannedSource, /open=\{openActionMenuKey === rowKey\}/);
  assert.match(plannedSource, /setOpenActionMenuKey\(open \? rowKey : null\)/);
  for (const label of ['Schedule workout', 'Edit', 'Duplicate', 'Delete']) {
    assert.ok(plannedSource.includes(label));
  }
});

test('template menu is controlled per row and keeps current actions', () => {
  assert.match(templateSource, /open=\{openActionMenuKey === rowKey\}/);
  for (const label of ['Edit', 'Duplicate', 'Delete']) {
    assert.ok(templateSource.includes(label));
  }
});

test('triggers are keyboard-accessible buttons and do not bubble row activation', () => {
  for (const source of [plannedSource, templateSource]) {
    assert.match(source, /type="button"/);
    assert.match(source, /aria-haspopup="menu"/);
    assert.match(source, /aria-expanded=\{openActionMenuKey === rowKey\}/);
    assert.match(source, /onPointerDown=\{\(event\) => event\.stopPropagation\(\)\}/);
    assert.match(source, /onClick=\{\(event\) => event\.stopPropagation\(\)\}/);
  }
});

test('missing optional persisted IDs disable dependent actions without disabling the menu', () => {
  assert.match(plannedSource, /disabled=\{!hasPlannedWorkoutId\}/);
  assert.match(templateSource, /disabled=\{!hasTemplateId\}/);
  const plannedTrigger = plannedSource.match(/<DropdownMenuTrigger[^]*?<\/DropdownMenuTrigger>/)?.[0] ?? '';
  const templateTrigger = templateSource.match(/<DropdownMenuTrigger[^]*?<\/DropdownMenuTrigger>/)?.[0] ?? '';
  assert.doesNotMatch(plannedTrigger, /disabled=/);
  assert.doesNotMatch(templateTrigger, /disabled=/);
});

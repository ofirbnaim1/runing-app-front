import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/components/coach-board/AssignFlow.tsx'), 'utf8');

test('assign step 1: "Edit" on an unsaved cell opens the block builder (to add a set), saves to the Library and goes on to the paces', () => {
  assert.match(source, /onEditCell=\{openBuilderFromCell\}/);
  assert.match(source, /<WorkoutBuilderDialog/);
  assert.match(source, /steps: toPlanSteps\(choice\.cell\.steps\)/);
  assert.match(source, /saveLabel=\{t\('Save and continue'\)\}/);
  const save = source.slice(source.indexOf('const saveBuilder'), source.indexOf("// The stage editor's"));
  assert.match(save, /validateBuilderValue\(builder\.value\)/);
  assert.match(save, /createWorkoutTemplate\(/);
  assert.match(save, /pick\(saved\);[\s\S]*setStep\(2\)/);
});

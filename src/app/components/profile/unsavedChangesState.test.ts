import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { isFormDirty, shouldBlockLeave } from './unsavedChangesState.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('a form is dirty only when a field differs from the loaded values', () => {
  const baseline = { firstName: 'Dana', goalName: '' };
  assert.equal(isFormDirty(baseline, { ...baseline }), false);
  assert.equal(isFormDirty(baseline, { ...baseline, firstName: 'Dan' }), true);
  // Typing and then deleting back to the loaded value is clean again.
  assert.equal(isFormDirty(baseline, { ...baseline, goalName: '' }), false);
  assert.equal(isFormDirty(baseline, { firstName: 'Dana', goalName: 'Berlin' }), true);
});

test('a picked photo waiting to upload counts as unsaved', () => {
  const baseline = { firstName: 'Dana' };
  assert.equal(isFormDirty(baseline, baseline, true), true);
});

test('nothing is dirty before the form has loaded', () => {
  assert.equal(isFormDirty(null, { firstName: 'Dana' }), false);
});

test('leaving asks only when dirty and the page changes', () => {
  assert.equal(shouldBlockLeave(true, { pathname: '/profile' }, { pathname: '/settings' }), true);
  assert.equal(shouldBlockLeave(false, { pathname: '/profile' }, { pathname: '/settings' }), false);
  assert.equal(shouldBlockLeave(true, { pathname: '/profile' }, { pathname: '/profile' }), false);
});

test('the bar sits above the floating dock and the guard uses an in-page dialog', () => {
  const source = read('src/app/components/profile/UnsavedChanges.tsx');

  assert.match(source, /g-dock-floating/);
  assert.match(source, /useBlocker\(/);
  assert.match(source, /blocker\.proceed\(\)/);
  assert.match(source, /blocker\.reset\(\)/);
  assert.match(source, /Unsaved changes/);
  assert.match(source, />\s*Discard\s*</);
  assert.doesNotMatch(source, /window\.confirm/);
});

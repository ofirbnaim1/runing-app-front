import assert from 'node:assert/strict';
import test from 'node:test';
import { findDuplicateTemplateName, normalizeTemplateName } from './library-name-check.ts';

const templates = [
  { templateId: 'a', name: 'INTV·5×(1.5K+90s)·~8.9KM' },
  { templateId: 'b', name: 'Track  Tuesday' },
];

test('names are compared ignoring case and spacing', () => {
  assert.equal(normalizeTemplateName('  Track   TUESDAY '), 'track tuesday');
  assert.equal(findDuplicateTemplateName('track tuesday', templates)?.templateId, 'b');
  assert.equal(findDuplicateTemplateName(' intv·5×(1.5k+90s)·~8.9km ', templates)?.templateId, 'a');
  assert.equal(findDuplicateTemplateName('Track Wednesday', templates), null);
});

test('an empty name never counts, and a workout may keep its own name', () => {
  assert.equal(findDuplicateTemplateName('   ', templates), null);
  assert.equal(findDuplicateTemplateName('Track Tuesday', templates, 'b'), null);
  assert.equal(findDuplicateTemplateName('Track Tuesday', templates, 'a')?.templateId, 'b');
});

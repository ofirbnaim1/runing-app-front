import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { formatProfileTime, parseOptionalProfileTime, validateOptionalTargetTime } from './profileTimeValidation.ts';

test('empty optional profile times remain null', () => {
  assert.equal(parseOptionalProfileTime('', 'mm:ss'), null);
  assert.equal(parseOptionalProfileTime('   ', 'h:mm:ss'), null);
  assert.equal(validateOptionalTargetTime(''), '');
});

test('valid pace, PB, and target examples are accepted', () => {
  assert.equal(parseOptionalProfileTime('05:30', 'mm:ss'), 330);
  assert.equal(parseOptionalProfileTime('26:32', 'mm:ss'), 1592);
  assert.equal(parseOptionalProfileTime('54:28', 'mm:ss'), 3268);
  assert.equal(parseOptionalProfileTime('2:05:56', 'h:mm:ss'), 7556);
  assert.equal(parseOptionalProfileTime('4:30:00', 'h:mm:ss'), 16200);
  assert.equal(validateOptionalTargetTime('1:55:00'), '1:55:00');
});

test('compact numbers and zero values are rejected', () => {
  for (const value of ['2632', '5428', '155']) {
    assert.throws(() => parseOptionalProfileTime(value, 'flexible'), /invalid_format/);
  }
  assert.throws(() => parseOptionalProfileTime('0:00:00', 'h:mm:ss'), /zero_time/);
  assert.throws(() => parseOptionalProfileTime('0', 'h:mm:ss'), /invalid_format/);
});

test('legacy zero values display as blank instead of a fake PB', () => {
  assert.equal(formatProfileTime(0, 'mm:ss'), '');
  assert.equal(formatProfileTime(null, 'h:mm:ss'), '');
});

test('profile submit stops before upload and save when time validation fails', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../components/me/ProfileEditor.tsx'), 'utf8');
  const guard = source.indexOf('if (hasTimeErrors) return;');
  const upload = source.indexOf('const profileImageUrl = await uploadImageIfNeeded();');
  const save = source.indexOf('await updateMyProfile(directChanges)');
  // The coach-approval range check on the training anchors also runs before the upload.
  const metricRanges = source.indexOf('metricRangeError(edit.metric, edit.value)');
  assert.ok(guard > 0 && guard < upload && upload < save);
  assert.ok(metricRanges > guard && metricRanges < upload);
});

test('profile editor includes field-specific examples and optional guidance', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../components/profile/AthleteProfileEditorSections.tsx'), 'utf8');
  const profileSource = readFileSync(resolve(import.meta.dirname, '../components/me/ProfileEditor.tsx'), 'utf8');
  assert.ok(profileSource.includes('05:30'));
  for (const example of ['26:32', '54:28', '2:05:56', '4:30:00', '1:55:00']) {
    assert.ok(source.includes(example));
  }
  assert.match(source, /Leave empty if unknown\./);
});

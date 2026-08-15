import assert from 'node:assert/strict';
import test from 'node:test';
import { commitDraftNumber, parseDraftNumberChange, resolveStepDurationValue } from './editable-number.ts';

test('minutes fields can be cleared to an empty draft while editing', () => {
  assert.deepEqual(parseDraftNumberChange(''), {
    kind: 'empty',
    draft: '',
  });
});

test('distance fields accept a replacement value after being emptied', () => {
  assert.deepEqual(parseDraftNumberChange('12.5'), {
    kind: 'valid',
    draft: '12.5',
    value: 12.5,
  });
});

test('repeat count blur normalization still enforces a minimum integer', () => {
  const result = commitDraftNumber('', (nextValue) => {
    if (nextValue == null || nextValue < 2) {
      return 2;
    }

    return Math.floor(nextValue);
  });

  assert.equal(result.value, 2);
  assert.equal(result.draft, '2');
});

test('final committed values remain numbers instead of empty strings', () => {
  const result = commitDraftNumber('42');

  assert.equal(result.value, 42);
  assert.equal(typeof result.value, 'number');
});

test('explicitly cleared duration values stay empty instead of snapping back to 60', () => {
  assert.equal(resolveStepDurationValue(null, true), null);
  assert.equal(resolveStepDurationValue(undefined, false), 60);
});

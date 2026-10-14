import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXECUTION_STATUSES,
  EXECUTION_STATUS_LABELS,
  getExecutionStatusLabel,
  isExecutionStatus,
  normalizeExecutionStatus,
  readExecutionStatus,
  toExecutionStatusFilter,
} from './execution-status.ts';

test('the six backend execution statuses all have a display label', () => {
  assert.deepEqual([...EXECUTION_STATUSES], ['completed', 'partial', 'missed', 'planned', 'unplanned', 'cancelled']);
  for (const status of EXECUTION_STATUSES) {
    assert.equal(typeof EXECUTION_STATUS_LABELS[status], 'string');
    assert.notEqual(EXECUTION_STATUS_LABELS[status], '');
  }
  assert.equal(EXECUTION_STATUS_LABELS.completed, 'Completed');
  assert.equal(EXECUTION_STATUS_LABELS.unplanned, 'Unplanned');
});

test('isExecutionStatus only accepts the exact lower-case values', () => {
  assert.equal(isExecutionStatus('missed'), true);
  assert.equal(isExecutionStatus('Missed'), false);
  assert.equal(isExecutionStatus('scheduled'), false);
  assert.equal(isExecutionStatus(null), false);
  assert.equal(isExecutionStatus(3), false);
});

test('normalizeExecutionStatus trims and lower-cases, and rejects unknown values', () => {
  assert.equal(normalizeExecutionStatus(' Partial '), 'partial');
  assert.equal(normalizeExecutionStatus('CANCELLED'), 'cancelled');
  assert.equal(normalizeExecutionStatus('assigned'), null);
  assert.equal(normalizeExecutionStatus(''), null);
  assert.equal(normalizeExecutionStatus(undefined), null);
});

test('readExecutionStatus reads the field from API items and tolerates older payloads', () => {
  assert.equal(readExecutionStatus({ assignedWorkoutId: 'a1', status: 'assigned', executionStatus: 'missed' }), 'missed');
  assert.equal(readExecutionStatus({ activityId: '42', executionStatus: 'unplanned' }), 'unplanned');
  // The legacy `status` field is never used to derive the execution status.
  assert.equal(readExecutionStatus({ status: 'completed' }), null);
  assert.equal(readExecutionStatus({ executionStatus: null }), null);
  assert.equal(readExecutionStatus({ executionStatus: 'bogus' }), null);
  assert.equal(readExecutionStatus(null), null);
  assert.equal(readExecutionStatus('completed'), null);
});

test('getExecutionStatusLabel uses a non-empty override such as "5 of 6 reps"', () => {
  assert.equal(getExecutionStatusLabel('completed'), 'Completed');
  assert.equal(getExecutionStatusLabel('completed', 'Done'), 'Done');
  assert.equal(getExecutionStatusLabel('partial', '5 of 6 reps'), '5 of 6 reps');
  assert.equal(getExecutionStatusLabel('missed', '   '), 'Missed');
  assert.equal(getExecutionStatusLabel('planned', null), 'Planned');
});

test('toExecutionStatusFilter builds the comma-separated query value without duplicates', () => {
  assert.equal(toExecutionStatusFilter(['completed', 'partial']), 'completed,partial');
  assert.equal(toExecutionStatusFilter(['missed', 'missed']), 'missed');
  assert.equal(toExecutionStatusFilter([]), '');
});

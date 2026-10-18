import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { getLang, setLang } from '../../i18n/i18n.ts';
import {
  buildContentPayload,
  buildLibraryCopyPayload,
  canEditAssignmentContent,
  customizeBannerText,
  describeContentSave,
  isOnAthleteWatch,
  replaceAssignment,
} from './assignment-edit.ts';
import type { WorkoutBuilderValue } from './workout-builder-state.ts';

const leaf: WorkoutStep = {
  stepKey: 'k1', stepType: 'run', advancementType: 'automatic', durationKind: 'time', durationValue: 45, durationUnit: 'minutes',
  plannedNotes: 'Easy', repeatCount: null, children: [],
};

const value: WorkoutBuilderValue = {
  name: '  Easy 45  ', workoutType: 'easy', folderId: '', code: '', codeManual: false, description: ' Relax ', notes: ' Keep it easy ', steps: [leaf],
};

test('only scheduled, not completed or cancelled workouts can be edited', () => {
  assert.equal(canEditAssignmentContent({ status: 'assigned', deliveryStatus: 'not_sent' }), true);
  assert.equal(canEditAssignmentContent({ status: 'assigned', deliveryStatus: 'sent' }), true);
  assert.equal(canEditAssignmentContent({ status: 'assigned', deliveryStatus: 'failed' }), true);
  assert.equal(canEditAssignmentContent({ status: 'completed', deliveryStatus: 'completed' }), false);
  assert.equal(canEditAssignmentContent({ status: 'cancelled', deliveryStatus: 'not_sent' }), false);
  assert.equal(canEditAssignmentContent({ status: 'assigned', deliveryStatus: 'completed' }), false);
  assert.equal(canEditAssignmentContent(null), false);
});

test('a workout is on the watch once sent or when Garmin ids exist', () => {
  assert.equal(isOnAthleteWatch({ deliveryStatus: 'sent' }), true);
  assert.equal(isOnAthleteWatch({ deliveryStatus: 'failed', garminWorkoutId: '123' }), true);
  assert.equal(isOnAthleteWatch({ deliveryStatus: 'not_sent', garminScheduleId: 's1' }), true);
  assert.equal(isOnAthleteWatch({ deliveryStatus: 'not_sent' }), false);
});

test('the content payload trims, uses the suggested code and sends plan steps only', () => {
  const payload = buildContentPayload(value, { clubId: 'club-1', coachEmail: 'coach@example.com' });
  assert.equal(payload.name, 'Easy 45');
  assert.equal(payload.code, 'EASY·45m·~8.2KM');
  assert.equal(payload.workoutType, 'easy');
  assert.equal(payload.description, 'Relax');
  assert.equal(payload.notes, 'Keep it easy');
  assert.equal(payload.clubId, 'club-1');
  assert.equal(payload.steps.length, 1);
  assert.notEqual(payload.steps[0].stepKey, 'k1');

  const typed = buildContentPayload({ ...value, code: ' MINE ', codeManual: true }, { clubId: 'c', coachEmail: 'e' });
  assert.equal(typed.code, 'MINE');
});

test('the library copy request carries the client request id, folder and the edited content', () => {
  const request = buildLibraryCopyPayload(value, { name: ' Easy 45 (customized) ', folderId: 'f-easy' }, { clubId: 'club-1', coachEmail: 'coach@example.com' }, 'req-1');
  assert.equal(request.clientRequestId, 'req-1');
  assert.equal(request.name, 'Easy 45 (customized)');
  assert.equal(request.folderId, 'f-easy');
  assert.equal(request.code, 'EASY·45m·~8.2KM');
  assert.equal(request.description, 'Relax');
  assert.equal(request.workoutType, 'easy');
  // The same inputs give the same id, which is what makes a double click safe on the server.
  const again = buildLibraryCopyPayload(value, { name: 'Easy 45 (customized)', folderId: 'f-easy' }, { clubId: 'club-1', coachEmail: 'coach@example.com' }, 'req-1');
  assert.equal(again.clientRequestId, request.clientRequestId);
});

test('the banner names the athlete, in English and Hebrew', () => {
  assert.equal(customizeBannerText('Dana Levi'), 'Changes apply only to Dana Levi’s workout — the library workout will not change.');
  assert.equal(customizeBannerText(' '), 'Changes apply only to this athlete’s workout — the library workout will not change.');
  const previous = getLang();
  setLang('he');
  try {
    assert.equal(customizeBannerText('דנה'), 'השינויים יחולו רק על האימון של דנה — האימון בספרייה לא ישתנה');
  } finally {
    setLang(previous);
  }
});

test('the save outcome mentions the library copy and warns when Garmin failed', () => {
  const plain = describeContentSave({ deliveryStatus: 'not_sent' }, false, 'Dana', null);
  assert.equal(plain.message, 'Updated for Dana only.');
  assert.equal(plain.garminWarning, '');

  const copy = describeContentSave({ deliveryStatus: 'sent' }, true, 'Dana', 'Track (customized)');
  assert.equal(copy.message, 'Updated for Dana only, and saved to the library as “Track (customized)”.');
  assert.equal(copy.garminWarning, '');

  const failed = describeContentSave({ deliveryStatus: 'failed' }, true, 'Dana', null);
  assert.match(failed.garminWarning, /could not be sent to Garmin/);

  // A failed delivery on a workout that was never on the watch is not news about this edit.
  assert.equal(describeContentSave({ deliveryStatus: 'failed' }, false, 'Dana', null).garminWarning, '');
});

test('replacing an assignment changes only that one', () => {
  const list = [
    { assignedWorkoutId: 'a', name: 'A', isCustomized: false },
    { assignedWorkoutId: 'b', name: 'B', isCustomized: false },
  ];
  const next = replaceAssignment(list, { assignedWorkoutId: 'b', name: 'B2', isCustomized: true });
  assert.deepEqual(next, [
    { assignedWorkoutId: 'a', name: 'A', isCustomized: false },
    { assignedWorkoutId: 'b', name: 'B2', isCustomized: true },
  ]);
  assert.equal(list[1].name, 'B');
});

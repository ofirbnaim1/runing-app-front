import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutAssignmentPreviewItem, WorkoutStep } from '../../api/planning-contracts.ts';
import {
  buildScheduleEstimateRows,
  buildScheduleRequest,
  changeScheduleMode,
  createScheduleForm,
  describeGarminSendOutcome,
  describeScheduleRecipients,
  describeScheduledDone,
  resolveScheduleRecipients,
  scheduleAthleteName,
  scheduleConfirmLabel,
  schedulePreviewKey,
  scheduleSourceFromPlanned,
  scheduleSourceFromTemplate,
  sendableAssignments,
  toggleScheduleAthlete,
  validateScheduleForm,
} from './schedule-dialog-state.ts';

const athletes = [
  { athleteId: 'a1', displayName: 'Dana Levi', email: 'dana@example.com', base10kPaceSeconds: 300 },
  { athleteId: 'a2', displayName: '', firstName: 'Noa', lastName: 'Cohen', email: 'noa@example.com', base10kPaceSeconds: null },
  { athleteId: 'a3', displayName: '', firstName: '', lastName: '', email: 'tal@example.com' },
];
const groups = [
  { groupId: 'g1', name: 'Track group', memberAthleteIds: ['a1', 'a3', 'gone'] },
  { groupId: 'g2', name: 'Empty', memberAthleteIds: null },
];
const owner = { clubId: 'club-1', coachEmail: 'coach@example.com' };

const step = (partial: Partial<WorkoutStep>): WorkoutStep => ({
  stepKey: 'k',
  stepType: 'run',
  advancementType: 'automatic',
  durationKind: 'distance',
  durationValue: 1,
  durationUnit: 'km',
  plannedNotes: '',
  repeatCount: null,
  children: [],
  ...partial,
});

test('sources keep the endpoint family: Library workouts are templates, old ones are planned', () => {
  const steps = [step({})];
  assert.deepEqual(scheduleSourceFromTemplate({ templateId: 't1', name: '6×800', steps }), { kind: 'template', id: 't1', name: '6×800', code: '', steps });
  assert.deepEqual(scheduleSourceFromPlanned({ plannedWorkoutId: 'p1', name: 'Old', steps }), { kind: 'planned', id: 'p1', name: 'Old', code: '', steps });
});

test('a fresh form starts on one athlete with what the caller already knows', () => {
  assert.deepEqual(createScheduleForm(), { workoutId: '', scheduledDate: '', mode: 'single', athleteId: '', athleteIds: [], groupId: '' });
  assert.deepEqual(createScheduleForm({ workoutId: 't1', scheduledDate: '2026-10-15', athleteId: 'a2' }), {
    workoutId: 't1', scheduledDate: '2026-10-15', mode: 'single', athleteId: 'a2', athleteIds: [], groupId: '',
  });
});

test('switching modes carries the chosen athletes across', () => {
  const single = createScheduleForm({ workoutId: 't1', athleteId: 'a1' });
  const multiple = changeScheduleMode(single, 'multiple');
  assert.deepEqual([multiple.mode, multiple.athleteId, multiple.athleteIds], ['multiple', '', ['a1']]);
  const two = toggleScheduleAthlete(multiple, 'a2', true);
  assert.deepEqual(two.athleteIds, ['a1', 'a2']);
  // Several athletes do not collapse into one; one does.
  assert.equal(changeScheduleMode(two, 'single').athleteId, '');
  assert.equal(changeScheduleMode(toggleScheduleAthlete(two, 'a1', false), 'single').athleteId, 'a2');
  const group = changeScheduleMode({ ...two, groupId: 'stale' }, 'group');
  assert.deepEqual([group.athleteId, group.athleteIds, group.groupId], ['', [], '']);
  assert.equal(changeScheduleMode(group, 'group'), group);
  assert.equal(changeScheduleMode({ ...group, groupId: 'g1' }, 'single').groupId, '');
});

test('recipients follow the mode, in roster order, ignoring unknown ids', () => {
  const base = createScheduleForm({ athleteId: 'a2' });
  assert.deepEqual(resolveScheduleRecipients(base, athletes, groups).map((a) => a.athleteId), ['a2']);
  assert.deepEqual(resolveScheduleRecipients({ ...base, athleteId: 'missing' }, athletes, groups), []);
  assert.deepEqual(
    resolveScheduleRecipients({ ...base, mode: 'multiple', athleteIds: ['a3', 'a1', 'missing'] }, athletes, groups).map((a) => a.athleteId),
    ['a1', 'a3'],
  );
  assert.deepEqual(resolveScheduleRecipients({ ...base, mode: 'group', groupId: 'g1' }, athletes, groups).map((a) => a.athleteId), ['a1', 'a3']);
  assert.deepEqual(resolveScheduleRecipients({ ...base, mode: 'group', groupId: 'g2' }, athletes, groups), []);
  assert.deepEqual(resolveScheduleRecipients({ ...base, mode: 'group', groupId: '' }, athletes, groups), []);
});

test('names and recipient summaries are plain', () => {
  assert.deepEqual(athletes.map(scheduleAthleteName), ['Dana Levi', 'Noa Cohen', 'tal@example.com']);
  assert.equal(scheduleAthleteName({ athleteId: 'x' }), 'Athlete');
  const form = createScheduleForm({ athleteId: 'a1' });
  assert.equal(describeScheduleRecipients(form, [athletes[0]], groups), 'Dana Levi');
  assert.equal(describeScheduleRecipients(form, [], groups), 'No athlete chosen');
  assert.equal(describeScheduleRecipients({ ...form, mode: 'multiple' }, athletes, groups), '3 athletes');
  assert.equal(describeScheduleRecipients({ ...form, mode: 'multiple' }, [athletes[1]], groups), '1 athlete');
  assert.equal(describeScheduleRecipients({ ...form, mode: 'multiple' }, [], groups), 'No athletes chosen');
  assert.equal(describeScheduleRecipients({ ...form, mode: 'group', groupId: 'g1' }, [athletes[0], athletes[2]], groups), 'Track group · 2 athletes');
  assert.equal(describeScheduleRecipients({ ...form, mode: 'group', groupId: '' }, [], groups), 'No group chosen');
});

test('validation names the first missing thing', () => {
  const ready = createScheduleForm({ workoutId: 't1', scheduledDate: '2026-10-15', athleteId: 'a1' });
  assert.equal(validateScheduleForm(ready), '');
  assert.equal(validateScheduleForm({ ...ready, workoutId: ' ' }), 'Choose a workout.');
  assert.equal(validateScheduleForm({ ...ready, scheduledDate: '' }), 'Choose a day.');
  assert.equal(validateScheduleForm({ ...ready, athleteId: '' }), 'Choose an athlete.');
  assert.equal(validateScheduleForm({ ...ready, mode: 'multiple' }), 'Choose at least one athlete.');
  assert.equal(validateScheduleForm({ ...ready, mode: 'multiple', athleteIds: ['a1'] }), '');
  assert.equal(validateScheduleForm({ ...ready, mode: 'group' }), 'Choose a group.');
});

test('the request sends only the field of the chosen mode', () => {
  const ready = createScheduleForm({ workoutId: 't1', scheduledDate: '2026-10-15', athleteId: 'a1' });
  assert.deepEqual(buildScheduleRequest(ready, owner), {
    clubId: 'club-1', coachEmail: 'coach@example.com', scheduledDate: '2026-10-15', athleteId: 'a1', athleteIds: undefined, groupId: undefined,
  });
  assert.deepEqual(buildScheduleRequest({ ...ready, mode: 'multiple', athleteIds: ['a1', 'a2'] }, owner).athleteIds, ['a1', 'a2']);
  assert.equal(buildScheduleRequest({ ...ready, mode: 'multiple', athleteIds: ['a1', 'a2'] }, owner).athleteId, undefined);
  const group = buildScheduleRequest({ ...ready, mode: 'group', groupId: 'g1' }, owner);
  assert.deepEqual([group.athleteId, group.athleteIds, group.groupId], [undefined, undefined, 'g1']);
});

test('the preview refreshes only when the request changes and is complete', () => {
  const ready = createScheduleForm({ workoutId: 't1', scheduledDate: '2026-10-15', athleteId: 'a1' });
  assert.equal(schedulePreviewKey(ready, 0), '');
  assert.equal(schedulePreviewKey({ ...ready, scheduledDate: '' }, 1), '');
  const key = schedulePreviewKey(ready, 1);
  assert.notEqual(key, '');
  assert.equal(schedulePreviewKey({ ...ready }, 1), key);
  assert.notEqual(schedulePreviewKey({ ...ready, scheduledDate: '2026-10-16' }, 1), key);
  const many = { ...ready, mode: 'multiple' as const, athleteIds: ['a2', 'a1'] };
  assert.equal(schedulePreviewKey(many, 2), schedulePreviewKey({ ...many, athleteIds: ['a1', 'a2'] }, 2));
});

test('the confirm button says how many athletes', () => {
  assert.equal(scheduleConfirmLabel(0, false), 'Schedule workout');
  assert.equal(scheduleConfirmLabel(1, false), 'Schedule workout');
  assert.equal(scheduleConfirmLabel(4, false), 'Schedule for 4 athletes');
  assert.equal(scheduleConfirmLabel(4, true), 'Scheduling...');
});

test('estimate rows use each athlete’s resolved steps from the server preview', () => {
  const fallback = [step({ plannedNotes: 'easy' })];
  const preview: WorkoutAssignmentPreviewItem[] = [{
    athleteId: 'a1',
    resolvedSteps: [{
      ...step({ durationValue: 2 }),
      targetKind: 'easy', resolvedDisplayText: '5:00 /km', resolvedPaceSecondsPerKm: 300, resolvedHeartRateBpm: null,
      effortLabel: 'Easy', isNumericComparable: true, children: [],
    }],
    estimatedDurationSeconds: 600,
    estimatedDistanceMeters: 2000,
    estimatedAvgPaceSecondsPerKm: 300,
    estimateStatus: 'complete',
    estimateWarnings: [],
  }];
  const rows = buildScheduleEstimateRows([athletes[0], athletes[1]], preview, fallback, '');
  assert.equal(rows[0].name, 'Dana Levi');
  assert.equal(rows[0].hasEstimate, true);
  assert.equal(rows[0].unavailable, null);
  assert.equal(rows[0].base10kPaceSeconds, 300);
  assert.match(rows[0].summary, /^10:00 · 2\.00\s+km · 5:00\s+\/km$/);
  // No preview for Noa: the workout's own steps and the reason instead of a breakdown.
  assert.equal(rows[1].hasEstimate, false);
  assert.equal(rows[1].steps, fallback);
  assert.equal(rows[1].unavailable, 'Open steps do not have estimated distance or time.');
  assert.equal(buildScheduleEstimateRows([athletes[1]], [], fallback, 'Preview failed.')[0].unavailable, 'Preview failed.');
});

test('done and Garmin notices are plain', () => {
  assert.equal(describeScheduledDone('Dana Levi', '2026-10-16'), 'Dana Levi · Fri, Oct 16');
  assert.equal(describeScheduledDone('3 athletes', ''), '3 athletes');
  const sendable = sendableAssignments([
    { status: 'assigned', deliveryStatus: 'not_sent' },
    { status: 'assigned', deliveryStatus: 'failed' },
    { status: 'assigned', deliveryStatus: 'sent' },
    { status: 'cancelled', deliveryStatus: 'not_sent' },
  ]);
  assert.equal(sendable.length, 2);
  assert.deepEqual(describeGarminSendOutcome([{ ok: true, who: 'Dana', message: '' }]), { success: 'Sent 1 workout to Garmin.', error: '' });
  assert.deepEqual(
    describeGarminSendOutcome([
      { ok: true, who: 'Dana', message: '' },
      { ok: false, who: 'Noa', message: 'Garmin is not connected.' },
      { ok: false, who: 'Tal', message: 'Other' },
    ]),
    { success: 'Sent 1 workout to Garmin.', error: '1 sent, 2 failed. Noa: Garmin is not connected.' },
  );
  assert.deepEqual(describeGarminSendOutcome([]), { success: '', error: '' });
});

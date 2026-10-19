import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { TrainingPlan, TrainingPlanApplyResponse, WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts.ts';
import {
  PLAN_MAX_ITEMS,
  addPlanItem,
  applySuggestedPhases,
  buildPlanApplyRequest,
  copyPlanItem,
  copyPlanWeek,
  createPlanApplyForm,
  describePlanApplyDone,
  draftFromPlan,
  emptyPlanDraft,
  formatPlanHours,
  formatPlanKm,
  isDraftDirty,
  isPlanPreviewBlocked,
  itemsOnDay,
  movePlanItem,
  planApplyPreviewKey,
  planTotals,
  removePlanItem,
  resolvePlanItem,
  setPlanWeeks,
  setWeekDetail,
  suggestPhases,
  toSaveRequest,
  togglePlanApplyAthlete,
  updatePlanItem,
  validatePlanApplyForm,
  validatePlanDraft,
  weekTotals,
} from './training-plan-state.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const owner = { clubId: 'club-1', coachEmail: 'coach@example.com' };

function step(meters: number, notes = '5:00'): WorkoutStep {
  return {
    stepKey: `s-${meters}`,
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'distance',
    durationValue: meters / 1000,
    durationUnit: 'km',
    plannedNotes: notes,
    repeatCount: null,
    children: [],
  };
}

function template(id: string, meters: number, extra: Partial<WorkoutTemplate> = {}): WorkoutTemplate {
  return {
    templateId: id,
    name: `Workout ${id}`,
    notes: '',
    code: '',
    steps: [step(meters)],
    version: 1,
    status: 'active',
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-01T00:00:00Z',
    ...extra,
  } as WorkoutTemplate;
}

const templates = new Map([
  ['easy', template('easy', 8000)],
  ['long', template('long', 20000)],
  ['gone', template('gone', 5000, { status: 'archived' })],
]);

function draftWith() {
  let draft = { ...emptyPlanDraft(), name: 'Plan', weeks: 4 };
  draft = addPlanItem(draft, 1, 1, { kind: 'template', templateId: 'easy' });
  draft = addPlanItem(draft, 1, 6, { kind: 'template', templateId: 'long' });
  draft = addPlanItem(draft, 2, 1, { kind: 'template', templateId: 'easy' });
  return draft;
}

test('adding, moving, copying and removing sessions keeps week and day in range', () => {
  let draft = draftWith();
  assert.equal(draft.items.length, 3);
  assert.equal(itemsOnDay(draft, 1, 6).length, 1);

  // Out of range is a no-op.
  assert.equal(addPlanItem(draft, 5, 0, { kind: 'template', templateId: 'easy' }), draft);
  assert.equal(addPlanItem(draft, 1, 7, { kind: 'template', templateId: 'easy' }), draft);

  const longId = itemsOnDay(draft, 1, 6)[0].itemId;
  draft = movePlanItem(draft, longId, 3, 0);
  assert.equal(itemsOnDay(draft, 1, 6).length, 0);
  assert.equal(itemsOnDay(draft, 3, 0)[0].itemId, longId);
  assert.equal(movePlanItem(draft, longId, 9, 0), draft);

  draft = copyPlanItem(draft, longId, 4, 6);
  assert.equal(draft.items.length, 4);
  const copy = itemsOnDay(draft, 4, 6)[0];
  assert.notEqual(copy.itemId, longId);
  assert.equal(copy.templateId, 'long');

  draft = removePlanItem(draft, copy.itemId);
  assert.equal(draft.items.length, 3);
});

test('a plan holds at most PLAN_MAX_ITEMS sessions', () => {
  let draft = { ...emptyPlanDraft(), weeks: 24 };
  for (let i = 0; i < PLAN_MAX_ITEMS + 5; i += 1) {
    draft = addPlanItem(draft, (i % 24) + 1, i % 7, { kind: 'template', templateId: 'easy' });
  }
  assert.equal(draft.items.length, PLAN_MAX_ITEMS);
});

test('key session flag and notes update one item only', () => {
  let draft = draftWith();
  const id = draft.items[0].itemId;
  draft = updatePlanItem(draft, id, { isKeySession: true, notes: 'Go easy' });
  assert.equal(draft.items.filter((item) => item.isKeySession).length, 1);
  assert.equal(draft.items.find((item) => item.itemId === id)?.notes, 'Go easy');
});

test('shrinking the plan drops sessions and labels beyond the last week; growing keeps them', () => {
  let draft = draftWith();
  draft = setWeekDetail(draft, 2, { phase: 'build' });
  draft = setWeekDetail(draft, 4, { phase: 'taper' });
  const shrunk = setPlanWeeks(draft, 1);
  assert.equal(shrunk.weeks, 1);
  assert.deepEqual(shrunk.items.map((item) => item.week), [1, 1]);
  assert.equal(shrunk.weekDetails.length, 0);
  assert.equal(setPlanWeeks(draft, 99).weeks, 24);
  assert.equal(setPlanWeeks(draft, 0).weeks, 1);
  assert.equal(setPlanWeeks(draft, 8).items.length, 3);
});

test('copying a week replaces the target week and copies its phase', () => {
  let draft = draftWith();
  draft = setWeekDetail(draft, 1, { phase: 'base' });
  const copied = copyPlanWeek(draft, 1, 2);
  assert.equal(itemsOnDay(copied, 2, 1).length, 1);
  assert.equal(itemsOnDay(copied, 2, 6).length, 1);
  assert.equal(copied.weekDetails.find((week) => week.week === 2)?.phase, 'base');
  assert.equal(copied.items.filter((item) => item.week === 1).length, 2);
  assert.equal(copyPlanWeek(draft, 1, 1), draft);
  assert.equal(copyPlanWeek(draft, 1, 9), draft);
});

test('week phase labels are set, cleared and kept sorted', () => {
  let draft = emptyPlanDraft();
  draft = setWeekDetail(draft, 3, { phase: 'peak' });
  draft = setWeekDetail(draft, 1, { notes: 'Start easy' });
  assert.deepEqual(draft.weekDetails.map((week) => week.week), [1, 3]);
  draft = setWeekDetail(draft, 3, { phase: '' });
  assert.deepEqual(draft.weekDetails.map((week) => week.week), [1]);
  draft = setWeekDetail(draft, 1, { notes: '  ' });
  assert.equal(draft.weekDetails.length, 0);
});

test('suggested phases taper at the end, peak before it and recover every fourth week', () => {
  const twelve = suggestPhases(12);
  assert.equal(twelve.length, 12);
  assert.deepEqual(twelve.slice(-2), ['taper', 'taper']);
  assert.deepEqual(twelve.slice(-4, -2), ['peak', 'peak']);
  assert.equal(twelve[3], 'recovery');
  assert.equal(twelve[0], 'base');
  assert.ok(twelve.includes('build'));
  assert.deepEqual(suggestPhases(6).slice(-1), ['taper']);
  assert.deepEqual(suggestPhases(2), ['build', 'build']);
  assert.equal(applySuggestedPhases({ ...emptyPlanDraft(), weeks: 8 }).weekDetails.length, 8);
});

test('week and plan totals sum the estimates of the sessions', () => {
  const draft = draftWith();
  const week1 = weekTotals(draft, 1, templates);
  assert.equal(week1.sessions, 2);
  assert.equal(week1.meters, 28000);
  assert.equal(formatPlanKm(week1), '28');
  const all = planTotals(draft, templates);
  assert.equal(all.sessions, 3);
  assert.equal(all.meters, 36000);
  assert.equal(all.partial, false);
  assert.equal(formatPlanKm({ meters: 0, partial: false }), '—');
  assert.equal(formatPlanKm({ meters: 12345, partial: true }), '≈ 12.3');
  assert.equal(formatPlanHours({ seconds: 5400, partial: false }), '1:30');
  assert.equal(formatPlanHours({ seconds: 0, partial: false }), '—');
});

test('a session whose library workout is gone or archived is flagged and makes totals approximate', () => {
  let draft = draftWith();
  draft = addPlanItem(draft, 3, 2, { kind: 'template', templateId: 'gone' });
  draft = addPlanItem(draft, 3, 3, { kind: 'template', templateId: 'deleted' });
  const week3 = weekTotals(draft, 3, templates);
  assert.equal(week3.missing, 2);
  assert.equal(week3.partial, true);
  assert.equal(resolvePlanItem(draft.items[draft.items.length - 1], templates).missing, true);
  assert.equal(resolvePlanItem(draft.items[0], templates).name, 'Workout easy');
});

test('inline workouts count with their own steps and are saved with the plan', () => {
  let draft = { ...emptyPlanDraft(), name: 'Inline', weeks: 2 };
  draft = addPlanItem(draft, 1, 0, {
    kind: 'inline',
    inline: { name: 'Custom 5K', steps: [step(5000)] },
  });
  assert.equal(weekTotals(draft, 1, templates).meters, 5000);
  const request = toSaveRequest(draft, owner);
  assert.equal(request.items[0].templateId, null);
  assert.equal(request.items[0].inline?.name, 'Custom 5K');
});

test('validation asks for a name, a sane length and a positive race distance', () => {
  assert.notEqual(validatePlanDraft({ ...emptyPlanDraft(), name: '  ' }), '');
  assert.equal(validatePlanDraft({ ...emptyPlanDraft(), name: 'Ok' }), '');
  assert.notEqual(validatePlanDraft({ ...emptyPlanDraft(), name: 'Ok', raceDistanceKm: '-3' }), '');
  assert.notEqual(validatePlanDraft({ ...emptyPlanDraft(), name: 'Ok', weeks: 30 }), '');
  assert.equal(validatePlanDraft({ ...emptyPlanDraft(), name: 'Ok', raceDistanceKm: '10,5' }), '');
});

test('the save request carries the version of the loaded plan and trims text', () => {
  const plan = {
    planId: 'p1', clubId: 'club-1', name: 'Plan', description: '', goal: '10K', raceDistanceMeters: 10000, level: 'advanced',
    weeks: 4, sessionCount: 1, keySessionCount: 0,
    items: [{ itemId: 'i1', week: 1, dayOfWeek: 2, templateId: 'easy', inline: null, notes: ' x ', isKeySession: true }],
    weekDetails: [{ week: 1, phase: 'base', notes: '' }],
    createdByCoachEmail: '', updatedByCoachEmail: '', createdAt: '', updatedAt: '', version: 7,
  } as TrainingPlan;
  const draft = draftFromPlan(plan);
  assert.equal(draft.raceDistanceKm, '10');
  const request = toSaveRequest({ ...draft, name: '  New  ' }, owner);
  assert.equal(request.expectedVersion, 7);
  assert.equal(request.name, 'New');
  assert.equal(request.raceDistanceMeters, 10000);
  assert.equal(request.items[0].notes, 'x');
  assert.equal(request.items[0].itemId, 'i1');
  // A new plan has no version to check.
  assert.equal('expectedVersion' in toSaveRequest({ ...emptyPlanDraft(), name: 'n' }, owner), false);
});

test('dirty detection ignores item ids and order', () => {
  const draft = draftWith();
  const same = { ...draft, items: [...draft.items].reverse().map((item) => ({ ...item, itemId: `other-${item.itemId}` })) };
  assert.equal(isDraftDirty(same, draft), false);
  assert.equal(isDraftDirty({ ...draft, name: 'Changed' }, draft), true);
  assert.equal(isDraftDirty(removePlanItem(draft, draft.items[0].itemId), draft), true);
});

test('the apply form needs athletes or a group and a date, and builds both request shapes', () => {
  let form = createPlanApplyForm('2026-10-18');
  assert.notEqual(validatePlanApplyForm(form), '');
  form = togglePlanApplyAthlete(form, 'a1', true);
  form = togglePlanApplyAthlete(form, 'a2', true);
  form = togglePlanApplyAthlete(form, 'a1', false);
  assert.deepEqual(form.athleteIds, ['a2']);
  assert.equal(validatePlanApplyForm(form), '');

  const athletes = buildPlanApplyRequest(form, owner, true);
  assert.deepEqual(athletes.athleteIds, ['a2']);
  assert.equal(athletes.groupId, undefined);
  assert.equal(athletes.dryRun, true);
  assert.equal(athletes.anchor, 'start');
  assert.equal(athletes.skipPast, true);

  const group = buildPlanApplyRequest({ ...form, mode: 'group', groupId: 'g1', anchor: 'end', date: '2026-11-14' }, owner, false);
  assert.equal(group.groupId, 'g1');
  assert.equal(group.athleteIds, undefined);
  assert.equal(group.anchor, 'end');
  assert.equal(group.dryRun, false);
  assert.notEqual(validatePlanApplyForm({ ...form, mode: 'group', groupId: '' }), '');
  assert.notEqual(validatePlanApplyForm({ ...form, date: '' }), '');
});

test('the preview key changes with every choice that changes the result', () => {
  const form = togglePlanApplyAthlete(createPlanApplyForm('2026-10-18'), 'a1', true);
  const key = planApplyPreviewKey(form);
  assert.equal(planApplyPreviewKey({ ...form }), key);
  assert.notEqual(planApplyPreviewKey({ ...form, date: '2026-10-25' }), key);
  assert.notEqual(planApplyPreviewKey({ ...form, anchor: 'end' }), key);
  assert.notEqual(planApplyPreviewKey({ ...form, skipPast: false }), key);
  assert.notEqual(planApplyPreviewKey(togglePlanApplyAthlete(form, 'a2', true)), key);
  // Order of the chosen athletes does not matter.
  assert.equal(
    planApplyPreviewKey({ ...form, athleteIds: ['b', 'a'] }),
    planApplyPreviewKey({ ...form, athleteIds: ['a', 'b'] }),
  );
});

test('a preview blocks confirming when it has problems or nothing to create', () => {
  const base: TrainingPlanApplyResponse = {
    planId: 'p', dryRun: true, anchor: 'start', planStartDate: '2026-10-18', firstDate: '2026-10-19', lastDate: '2026-11-14',
    weekdaysShifted: false, athleteCount: 2, sessionsPerAthlete: 10, skippedPastCount: 0, skippedDuplicateCount: 0,
    totalAssignments: 20, createdCount: 0, assignmentBatchId: null, conflicts: [], problems: [],
  };
  assert.equal(isPlanPreviewBlocked(null), true);
  assert.equal(isPlanPreviewBlocked(base), false);
  assert.equal(isPlanPreviewBlocked({ ...base, totalAssignments: 0 }), true);
  assert.equal(isPlanPreviewBlocked({ ...base, problems: [{ code: 'template_missing', message: 'x' }] }), true);
  assert.match(describePlanApplyDone({ createdCount: 20, athleteCount: 2, skippedDuplicateCount: 3 }), /20/);
});

test('the Library has a Plans tab that renders the plans section, and the section undoes an apply by batch', () => {
  const library = read('src/app/screens/PlanningTemplates.tsx');
  assert.match(library, /TrainingPlansSection/);
  assert.match(library, /tab === 'plans'/);
  const section = read('src/app/components/planning/TrainingPlansSection.tsx');
  assert.match(section, /cancelAssignmentBatch\(\{ clubId, coachEmail, assignmentBatchId \}\)/);
  assert.match(section, /onUndo: batchId/);
  const dialog = read('src/app/components/planning/TrainingPlanApplyDialog.tsx');
  assert.match(dialog, /buildPlanApplyRequest\(form, \{ clubId, coachEmail \}, true\)/);
  assert.match(dialog, /buildPlanApplyRequest\(form, \{ clubId, coachEmail \}, false\)/);
});

test('a new plan session starts as a key session only for quality and long workouts', () => {
  let draft = { ...emptyPlanDraft(), name: 'Plan', weeks: 4 };
  draft = addPlanItem(draft, 1, 1, { kind: 'template', templateId: 'easy', workoutType: 'easy' });
  draft = addPlanItem(draft, 1, 3, { kind: 'template', templateId: 'int', workoutType: 'intervals' });
  draft = addPlanItem(draft, 1, 6, { kind: 'template', templateId: 'long', workoutType: 'long' });
  draft = addPlanItem(draft, 2, 3, { kind: 'template', templateId: 'old', workoutType: '', code: 'THRS' });
  assert.deepEqual(draft.items.map((item) => item.isKeySession), [false, true, true, true]);
});

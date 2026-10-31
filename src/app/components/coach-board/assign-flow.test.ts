import assert from 'node:assert/strict';
import test from 'node:test';
import type { AssignedWorkout, WorkoutStep, WorkoutTemplateFolder } from '../../api/planning-contracts.ts';
import {
  adjustedName, applyAdjustment, assignParts, baseFields, chipTag, dayCheck, describeAdjustment, editableShape, explorerFolderOf, explorerFolders,
  fieldErrors, folderPath, formatPaceField, isFixedFolder, isStageSequence, lastUseByTemplate, mainSets, mergeLastUse, paceTone, parsePaceInput, pendingSummary, recipeCard, rosterLines,
  sortTemplates, thresholdOverLimit, weekQuality, withSets,
} from './assign-flow.ts';

let counter = 0;
function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  counter += 1;
  return {
    stepKey: `s${counter}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1,
    durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...overrides,
  };
}

// Intervals 8×800: 2 km warm-up, 8 × (800 m @I + 1:30 standing), 2 km cool-down.
const intervals = (): WorkoutStep[] => [
  step({ stepType: 'warmup', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
  step({
    stepType: 'repeat', repeatCount: 8, durationValue: null as never, durationUnit: null as never,
    children: [
      step({ stepType: 'run', durationValue: 800, durationUnit: 'meters', plannedNotes: 'vdot_interval' }),
      step({ stepType: 'rest', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' }),
    ],
  }),
  step({ stepType: 'cooldown', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
];

const plain = (text: string) => text.replace(/[\s⁦-⁩]+/g, ' ').replace(/ {2,}/g, ' ');
const folder = (folderId: string, name: string, parentFolderId = ''): WorkoutTemplateFolder => ({ folderId, clubId: 'c', name, parentFolderId } as WorkoutTemplateFolder);

test('explorer: type folders first in type order, my folders A–Z; nested folders stay inside', () => {
  const folders = [folder('f1', 'Track'), folder('f2', 'Tempo'), folder('f3', 'Intervals'), folder('f4', 'Short reps', 'f3'), folder('f5', 'Lost', 'gone')];
  const templates = [{ folderId: 'f3', name: 'a' }, { folderId: 'f3', name: 'b' }, { folderId: 'f4', name: 'c' }];

  const top = explorerFolders(folders, templates);
  assert.deepEqual(top.types.map((item) => [item.name, item.count, item.folders]), [['Tempo', 0, 0], ['Intervals', 2, 1]]);
  assert.deepEqual(top.mine.map((item) => item.name), ['Lost', 'Track']);
  const inside = explorerFolders(folders, templates, 'f3');
  assert.deepEqual(inside.types, []);
  assert.deepEqual(inside.mine.map((item) => [item.name, item.count]), [['Short reps', 1]]);
  assert.deepEqual(folderPath(folders, 'f4').map((item) => item.name), ['Intervals', 'Short reps']);
});

test('explorer: workouts filed nowhere open by type, in the coach type folder or an automatic one', () => {
  const folders = [folder('f2', 'Tempo'), folder('f1', 'Track')];
  const templates = [
    { folderId: '', name: 'Tempo 20', code: 'TMPO · 20m@T' },
    { folderId: 'deleted', name: 'Hills 8×200', code: 'HILL · 8×200m' },
    { folderId: '', name: 'Hills 10×200', code: 'HILL · 10×200m' },
    { folderId: 'f1', name: 'Track 400s' },
  ];
  const top = explorerFolders(folders, templates);
  assert.deepEqual(top.types.map((item) => [item.kind, item.workoutType, item.count]), [['type', 'tempo', 1], ['auto', 'hills', 2]]);
  assert.deepEqual(top.mine.map((item) => [item.name, item.count]), [['Track', 1]]);
  assert.equal(explorerFolderOf(templates[0], folders), 'f2');
  assert.equal(explorerFolderOf(templates[1], folders), 'type:hills');
  assert.equal(isFixedFolder(top.types[1]), true);
  assert.equal(isFixedFolder(top.types[0]), false);
});

test('recipe card: warm-up and cool-down lines, one main block per set with anchor and rest', () => {
  const card = recipeCard(intervals());
  assert.equal(plain(card.warmup), '2.00 km easy');
  assert.equal(plain(card.cooldown), '2.00 km easy');
  assert.deepEqual(card.mains, [{ repeats: 8, extent: '800 m', anchor: 'I', rest: '90s', after: '' }]);
  const tempo = recipeCard([step({ stepType: 'run', durationValue: 6, durationUnit: 'km', plannedNotes: 'vdot_threshold+5s' })]);
  assert.deepEqual(tempo.mains, [{ repeats: null, extent: tempo.mains[0].extent, anchor: 'T +5s', rest: '', after: '' }]);
});

// Warm-up, then 4 × 100 m strides, then the real main set 11 × 200 m.
const withStrides = (): WorkoutStep[] => [
  step({ stepType: 'warmup', durationValue: 3, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
  step({
    stepType: 'repeat', repeatCount: 4, durationValue: null as never, durationUnit: null as never,
    children: [
      step({ stepType: 'run', durationValue: 100, durationUnit: 'meters', plannedNotes: 'vdot_repetition' }),
      step({ stepType: 'recover', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
    ],
  }),
  step({
    stepType: 'repeat', repeatCount: 11, durationValue: null as never, durationUnit: null as never,
    children: [
      step({ stepType: 'run', durationValue: 200, durationUnit: 'meters', plannedNotes: 'vdot_repetition' }),
      step({ stepType: 'recover', durationValue: 200, durationUnit: 'meters', plannedNotes: 'vdot_easy' }),
    ],
  }),
  step({ stepType: 'cooldown', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
];

test('strides are never the main part: own recipe row, ✎ edits the 11 × 200 m set', () => {
  const steps = withStrides();
  const parts = assignParts(steps);
  assert.equal(parts.strides.length, 1);
  assert.deepEqual(parts.main.map((item) => item.repeatCount), [11]);
  const card = recipeCard(steps);
  assert.deepEqual(card.strides.map((block) => [block.repeats, block.extent]), [[4, '100 m']]);
  assert.deepEqual(card.mains.map((block) => [block.repeats, block.extent]), [[11, '200 m']]);
  const shape = editableShape(steps);
  assert.equal(shape.sets.length, 1);
  assert.equal(shape.sets[0].repeats, 11);
  assert.deepEqual(shape.sets[0].rep, { value: 200, unit: 'meters' });
  const base = baseFields(shape);
  const adjusted = applyAdjustment(steps, { ...base, sets: [{ ...base.sets[0], repeats: 10 }] });
  assert.equal(adjusted[1].repeatCount, 4);
  assert.equal(adjusted[2].repeatCount, 10);
});

test('main part with several sets: one set each, a rest between sets is not a set', () => {
  const steps = [
    step({ stepType: 'warmup', durationKind: 'time', durationValue: 20, durationUnit: 'minutes', plannedNotes: 'vdot_easy' }),
    step({
      stepType: 'repeat', repeatCount: 4, durationValue: null as never, durationUnit: null as never,
      children: [step({ stepType: 'run', durationValue: 100, durationUnit: 'meters', plannedNotes: 'vdot_repetition' })],
    }),
    step({
      stepType: 'repeat', repeatCount: 2, durationValue: null as never, durationUnit: null as never,
      children: [
        step({ stepType: 'run', durationValue: 1, durationUnit: 'km', plannedNotes: 'vdot_marathon' }),
        step({ stepType: 'rest', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
      ],
    }),
    step({ stepType: 'recover', durationKind: 'time', durationValue: 3, durationUnit: 'minutes', plannedNotes: 'vdot_easy' }),
    step({
      stepType: 'repeat', repeatCount: 4, durationValue: null as never, durationUnit: null as never,
      children: [
        step({ stepType: 'run', durationValue: 400, durationUnit: 'meters', plannedNotes: 'vdot_interval' }),
        step({ stepType: 'rest', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
      ],
    }),
    step({ stepType: 'run', durationKind: 'time', durationValue: 10, durationUnit: 'minutes', plannedNotes: 'vdot_threshold' }),
    step({ stepType: 'cooldown', durationKind: 'time', durationValue: 10, durationUnit: 'minutes', plannedNotes: 'vdot_easy' }),
  ];
  const sets = mainSets(steps);
  assert.deepEqual(sets.map((set) => [set.reps, set.anchor, Boolean(set.rest)]), [[2, 'M', true], [4, 'I', true], [1, 'T', false]]);
  assert.equal(recipeCard(steps).mains.length, 3);
  assert.equal(recipeCard(steps).strides.length, 1);
  assert.deepEqual(['I', 'T +5s', 'M', 'HM', '10K', 'R', 'E', '3:50', '⁦R⁩'].map(paceTone), ['i', 't', 'm', 'm', 'k', 'r', 'e', 'x', 'r']);
});

test('✎ with several sets: each set has its own fields, pace and badge; strides stay as they are', () => {
  const steps = [
    step({ stepType: 'warmup', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
    step({
      stepType: 'repeat', repeatCount: 4, durationValue: null as never, durationUnit: null as never,
      children: [step({ stepType: 'run', durationValue: 100, durationUnit: 'meters', plannedNotes: 'vdot_repetition' })],
    }),
    step({
      stepType: 'repeat', repeatCount: 2, durationValue: null as never, durationUnit: null as never,
      children: [
        step({ stepType: 'run', durationValue: 1, durationUnit: 'km', plannedNotes: 'vdot_marathon' }),
        step({ stepType: 'rest', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
      ],
    }),
    step({
      stepType: 'repeat', repeatCount: 4, durationValue: null as never, durationUnit: null as never,
      children: [
        step({ stepType: 'run', durationValue: 400, durationUnit: 'meters', plannedNotes: 'vdot_interval' }),
        step({ stepType: 'rest', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
      ],
    }),
    step({ stepType: 'recover', durationKind: 'time', durationValue: 3, durationUnit: 'minutes', plannedNotes: 'vdot_easy' }),
    step({ stepType: 'run', durationKind: 'time', durationValue: 10, durationUnit: 'minutes', plannedNotes: 'vdot_threshold' }),
    step({ stepType: 'cooldown', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
  ];
  const shape = editableShape(steps);
  assert.deepEqual(shape.sets.map((set) => set.after?.value ?? null), [null, 3, null]);
  assert.deepEqual(shape.sets.map((set) => [set.repeats, set.rep?.value, set.anchor, set.rest?.value ?? null]), [[2, 1, 'M', 60], [4, 400, 'I', 60], [null, 10, 'T', null]]);
  const base = baseFields(shape);
  const fields = { ...base, sets: [base.sets[0], { ...base.sets[1], repeats: 3, paceOffset: 5, after: 4 }, { ...base.sets[2], rep: 8 }] };
  const adjusted = applyAdjustment(steps, fields);
  assert.equal(adjusted[1].repeatCount, 4);
  assert.equal(adjusted[2].children[0].plannedNotes, 'vdot_marathon');
  assert.equal(adjusted[3].repeatCount, 3);
  assert.equal(adjusted[3].children[0].plannedNotes, 'vdot_interval+5s');
  assert.equal(adjusted[4].durationValue, 4);
  assert.equal(adjusted[5].durationValue, 8);
  assert.equal(adjusted[5].plannedNotes, 'vdot_threshold');
  assert.equal(plain(describeAdjustment(shape, fields)), 'set 2: 3×400 m · +5s · rest after set 2: 4m · set 3: 8m');
  assert.equal(adjustedName('Mix 2×1K + 4×400 + 10m', shape, fields), 'Mix 2×1K + 3×400 + 8m');
});

test('last use: the latest day per Library workout and its athletes; cancelled left out; sorts', () => {
  const uses = lastUseByTemplate([
    { sourceTemplateId: 't1', scheduledDate: '2026-10-05', athleteId: 'a', status: 'assigned' },
    { sourceTemplateId: 't1', scheduledDate: '2026-10-12', athleteId: 'a', status: 'assigned' },
    { sourceTemplateId: 't1', scheduledDate: '2026-10-12', athleteId: 'b', status: 'assigned' },
    { sourceTemplateId: 't2', scheduledDate: '2026-10-20', athleteId: 'a', status: 'cancelled' },
  ] as AssignedWorkout[]);
  assert.deepEqual(uses.get('t1'), { date: '2026-10-12', athletes: 2 });
  assert.equal(uses.has('t2'), false);
  const items = [{ templateId: 't2', name: 'Bravo', updatedAt: '2026-10-22' }, { templateId: 't1', name: 'Alpha', updatedAt: '2026-01-01' }];
  assert.deepEqual(sortTemplates(items, 'recent', uses, () => 0).map((item) => item.templateId), ['t1', 't2']);
  assert.deepEqual(sortTemplates(items, 'name', uses, () => 0).map((item) => item.templateId), ['t1', 't2']);
  assert.deepEqual(sortTemplates(items, 'volume', uses, (item) => (item.templateId === 't2' ? 9 : 1)).map((item) => item.templateId), ['t2', 't1']);
});

test('last use: club history from the server, overlaid with the board week (newer day wins, same day keeps the larger count)', () => {
  const merged = mergeLastUse(
    [
      { templateId: 'old', scheduledDate: '2026-09-01', athleteCount: 4 },
      { templateId: 'same', scheduledDate: '2026-10-28', athleteCount: 5 },
      { templateId: 'newer', scheduledDate: '2026-10-01', athleteCount: 6 },
    ],
    new Map([['same', { date: '2026-10-28', athletes: 2 }], ['newer', { date: '2026-10-27', athletes: 1 }], ['board', { date: '2026-10-26', athletes: 3 }]]),
  );
  assert.deepEqual(merged.get('old'), { date: '2026-09-01', athletes: 4 });
  assert.deepEqual(merged.get('same'), { date: '2026-10-28', athletes: 5 });
  assert.deepEqual(merged.get('newer'), { date: '2026-10-27', athletes: 1 });
  assert.deepEqual(merged.get('board'), { date: '2026-10-26', athletes: 3 });
});

test('week quality: Library workouts of the week only (autofill and cancelled left out), done = run', () => {
  const base = { athleteId: 'a', status: 'assigned', executionStatus: 'pending', workoutType: 'intervals', code: '' };
  const items = [
    { ...base, assignedWorkoutId: '1', scheduledDate: '2026-10-25', origin: 'library', garminActivityId: 'g1' },
    { ...base, assignedWorkoutId: '2', scheduledDate: '2026-10-28', origin: 'library' },
    { ...base, assignedWorkoutId: '3', scheduledDate: '2026-10-27', origin: 'week_autofill' },
    { ...base, assignedWorkoutId: '4', scheduledDate: '2026-11-01', origin: 'library' },
    { ...base, assignedWorkoutId: '5', scheduledDate: '2026-10-26', origin: 'library', status: 'cancelled' },
  ] as AssignedWorkout[];
  assert.deepEqual(weekQuality(items, 'a', '2026-10-25'), { done: 1, planned: 2 });
});

test('✎: shape of the workout, typed pace, validation, and the athlete copy (Library steps untouched)', () => {
  const steps = intervals();
  const shape = editableShape(steps);
  assert.deepEqual(shape.sets, [{ repeats: 8, rep: { value: 800, unit: 'meters' }, pace: { target: 'vdot_interval', offsetSeconds: 0 }, rest: { value: 90, unit: 'seconds' }, after: null, anchor: 'I' }]);
  assert.deepEqual(shape.warmup, { value: 2, unit: 'km' });

  assert.equal(parsePaceInput('+5', 208), 5);
  assert.equal(parsePaceInput('-10s', 208), -10);
  assert.equal(parsePaceInput('3:33', 208), 5);
  assert.equal(parsePaceInput('3:33', null), null);
  assert.equal(parsePaceInput('fast', 208), null);
  assert.equal(formatPaceField(5, 208), '+5s (3:33)');

  const base = baseFields(shape);
  const withSet = (change: object) => ({ ...base, sets: [{ ...base.sets[0], repeats: 6, paceOffset: 5, ...change }] });
  const fields = withSet({});
  assert.deepEqual(fieldErrors(fields), {});
  assert.ok(fieldErrors(withSet({ repeats: 0 }))['0.repeats']);
  assert.ok(fieldErrors(withSet({ paceOffset: 90 }))['0.paceOffset']);
  assert.ok(fieldErrors(withSet({ rest: -1 }))['0.rest']);

  const adjusted = applyAdjustment(steps, { ...withSet({ rest: 120 }), warmup: 3 });
  assert.equal(adjusted[0].durationValue, 3);
  assert.equal(adjusted[1].repeatCount, 6);
  assert.equal(adjusted[1].children[0].plannedNotes, 'vdot_interval+5s');
  assert.equal(adjusted[1].children[0].durationValue, 800);
  assert.equal(adjusted[1].children[1].durationValue, 120);
  assert.equal(steps[1].repeatCount, 8);
  assert.equal(steps[1].children[0].plannedNotes, 'vdot_interval');

  assert.equal(describeAdjustment(shape, fields), '6×800 m · +5s');
  assert.equal(adjustedName('Intervals 8×800', shape, fields), 'Intervals 6×800');
  assert.equal(adjustedName('Track session', shape, fields), 'Track session');
});

test('adjusted name: a changed distance or time is renamed too', () => {
  const easy = editableShape([step({ durationValue: 10, durationUnit: 'km' })]);
  const longer = baseFields(easy);
  longer.sets[0].rep = 13;
  assert.equal(adjustedName('ריצה קלה 10 ק"מ', easy, longer), 'ריצה קלה 13 ק"מ');
  assert.equal(adjustedName('Easy 10K', easy, longer), 'Easy 13K');
  assert.equal(adjustedName('Easy run', easy, longer), 'Easy run');
  assert.equal(adjustedName('Easy 110 km', easy, longer), 'Easy 110 km');

  const reps = editableShape([step({ stepType: 'repeat', durationKind: '', durationValue: null, durationUnit: '', repeatCount: 5, children: [
    step({ durationValue: 1500, durationUnit: 'meters' }), step({ stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' }),
  ] })]);
  const farther = baseFields(reps);
  farther.sets[0].rep = 1600;
  assert.equal(adjustedName('Intervals 5×1500', reps, farther), 'Intervals 5×1600');
  assert.equal(adjustedName('INT 5×(1.5K+90s)', reps, farther), 'INT 5×(1.6K+90s)');
});

test('day check: a hard day next to another hard day or the long run warns; easy days pass', () => {
  const base = { status: 'assigned', executionStatus: 'pending', origin: 'library' };
  const week = [
    { ...base, assignedWorkoutId: 'l', scheduledDate: '2026-10-30', workoutType: 'long', code: 'LONG · 24K' },
    { ...base, assignedWorkoutId: 't', scheduledDate: '2026-10-26', workoutType: 'tempo', code: 'TMPO · 3x3K@T' },
  ] as AssignedWorkout[];
  const label = (date: string) => date.slice(8);
  assert.deepEqual(dayCheck('2026-10-29', 'intervals', week, label), { tone: 'warn', label: 'A day before LONG (30)' });
  assert.deepEqual(dayCheck('2026-10-27', 'intervals', week, label), { tone: 'warn', label: 'A day after TMPO (26)' });
  assert.equal(dayCheck('2026-10-28', 'intervals', week, label).tone, 'ok');
  assert.equal(dayCheck('2026-10-29', 'easy', week, label).tone, 'ok');
  assert.equal(chipTag({ code: 'TMPO · 3x3K@T · 10K', name: 'x' }), 'TMPO 3x3K');
  assert.equal(chipTag({ code: '', name: 'Easy 8' }), 'Easy 8');
  // 2026-10-31 QA: a bracketed block was cut at its "@" ("THR 3×(2K").
  assert.equal(chipTag({ code: 'THR · 3×(2K@T/2m)', name: 'x' }), 'THR 3×2K');
  assert.equal(chipTag({ code: 'INTV·16×(400@5K+90s)·~17.3KM', name: 'x' }), 'INTV 16×400');
  assert.equal(chipTag({ code: 'INT · 2×(1K@T+400@I/2m)', name: 'x' }), 'INT 2×(1K+400)');
});

test('day check: the board\'s races, away days and workouts on the same day warn', () => {
  const base = { status: 'assigned', executionStatus: 'pending', origin: 'week_autofill' };
  const week = [{ ...base, assignedWorkoutId: 'e', scheduledDate: '2026-10-27', workoutType: 'easy', code: '', name: 'Easy 8' }] as AssignedWorkout[];
  const events = [
    { type: 'race' as const, title: 'Tel Aviv 10K', date: '2026-10-28', endDate: null },
    { type: 'unavailable' as const, title: 'Abroad', date: '2026-10-30', endDate: '2026-10-31' },
  ];
  const label = (date: string) => date.slice(8);
  assert.deepEqual(dayCheck('2026-10-28', 'intervals', week, label, events), { tone: 'warn', label: 'Race day: Tel Aviv 10K' });
  assert.deepEqual(dayCheck('2026-10-28', 'easy', week, label, events), { tone: 'warn', label: 'Race day: Tel Aviv 10K' });
  assert.deepEqual(dayCheck('2026-10-31', 'easy', week, label, events), { tone: 'warn', label: 'Not available on this day' });
  assert.equal(plain(dayCheck('2026-10-27', 'easy', week, label, events).label), 'Already has Easy 8 on this day');
  assert.deepEqual(dayCheck('2026-10-29', 'intervals', [], label, events), { tone: 'warn', label: 'A day after the race (28)' });
  assert.deepEqual(dayCheck('2026-10-26', 'intervals', [], label, events), { tone: 'ok', label: 'No quality next to it' });
});

test('pending and roster: counts across weeks, athlete lines by status', () => {
  const summary = pendingSummary([
    { assignedWorkoutId: '1', athleteId: 'a', athleteEmail: 'a@x', date: '2026-10-28', name: 'n', weekStart: '2026-10-25' },
    { assignedWorkoutId: '2', athleteId: 'b', athleteEmail: 'b@x', date: '2026-11-03', name: 'n', weekStart: '2026-11-01' },
    { assignedWorkoutId: '3', athleteId: 'a', athleteEmail: 'a@x', date: '2026-10-26', name: 'n', weekStart: '2026-10-25' },
  ]);
  assert.deepEqual(summary, { count: 3, weeks: 2, fromDate: '2026-10-26', toDate: '2026-11-03', emails: ['a@x', 'b@x'] });

  const base = { status: 'assigned', executionStatus: 'pending', code: '' };
  const items = [
    { ...base, assignedWorkoutId: '1', athleteId: 'a', scheduledDate: '2026-10-27', origin: 'library', workoutType: 'intervals', estimatedDistanceMeters: 10400 },
    { ...base, assignedWorkoutId: '2', athleteId: 'a', scheduledDate: '2026-10-28', origin: 'week_autofill', workoutType: 'easy', estimatedDistanceMeters: 8000 },
    { ...base, assignedWorkoutId: '3', athleteId: 'b', scheduledDate: '2026-10-28', origin: 'week_autofill', workoutType: 'easy', estimatedDistanceMeters: 8000 },
  ] as AssignedWorkout[];
  const lines = rosterLines([{ athleteId: 'a', name: 'A' }, { athleteId: 'b', name: 'B' }, { athleteId: 'c', name: 'C' }], items, '2026-10-25');
  assert.deepEqual(lines.map((line) => [line.runs, line.km, line.status]), [[2, 18, 'ready'], [1, 8, 'no_quality'], [0, 0, 'empty']]);
});

test('step 2 warns when the T km of the workout is over 10% of the weekly target (Daniels)', () => {
  const tempo = [
    step({ stepType: 'warmup', durationValue: 3, plannedNotes: 'vdot_easy' }),
    step({ stepType: 'repeat', repeatCount: 3, durationValue: null as never, durationUnit: null as never, children: [
      step({ durationValue: 2, plannedNotes: 'vdot_threshold' }),
      step({ stepType: 'rest', durationKind: 'time', durationValue: 60, durationUnit: 'seconds' }),
    ] }),
    step({ stepType: 'cooldown', durationValue: 2, plannedNotes: 'vdot_easy' }),
  ];
  assert.deepEqual(thresholdOverLimit(tempo, 40), { km: 6, limitKm: 4 });
  assert.equal(thresholdOverLimit(tempo, 60), null);
  assert.equal(thresholdOverLimit(tempo, null), null);
  assert.equal(thresholdOverLimit(intervals(), 20), null);
});

test('✎ "Add a set": 4×800 then 4×300 with a rest between, the Library workout unchanged', () => {
  const steps = [
    step({ stepType: 'warmup', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
    step({
      stepType: 'repeat', repeatCount: 4, durationValue: null as never, durationUnit: null as never,
      children: [
        step({ stepType: 'run', durationValue: 800, durationUnit: 'meters', plannedNotes: 'vdot_interval' }),
        step({ stepType: 'rest', durationKind: 'time', durationValue: 90, durationUnit: 'seconds' }),
      ],
    }),
    step({ stepType: 'cooldown', durationValue: 2, durationUnit: 'km', plannedNotes: 'vdot_easy' }),
  ];
  const grown = withSets(steps, 2);
  assert.equal(steps.length, 3);
  assert.deepEqual(grown.map((item) => item.stepType), ['warmup', 'repeat', 'recover', 'repeat', 'cooldown']);
  assert.notEqual(grown[3].stepKey, grown[1].stepKey);
  assert.notEqual(grown[3].children[0].stepKey, grown[1].children[0].stepKey);
  const shape = editableShape(steps);
  const base = baseFields(shape);
  const fields = {
    ...base,
    sets: [{ ...base.sets[0], after: 180 }, { ...base.sets[0], repeats: 4, rep: 300, rest: 60, after: null }],
  };
  const adjusted = applyAdjustment(steps, fields);
  assert.equal(mainSets(adjusted).length, 2);
  assert.equal(adjusted[2].durationValue, 180);
  assert.equal(adjusted[3].repeatCount, 4);
  assert.equal(adjusted[3].children[0].durationValue, 300);
  assert.equal(adjusted[3].children[1].durationValue, 60);
  assert.equal(adjusted[1].children[0].durationValue, 800);
  assert.match(describeAdjustment(shape, fields), /set 2: .*4×300 m/);
  assert.match(adjustedName('Intervals 4×800', shape, fields), /^Intervals 4×800 \+ 4×300 m$/);
});

test('✎ "Add a set" with no rest in the workout starts the new set after 3m', () => {
  const steps = [step({ stepType: 'run', durationKind: 'time', durationValue: 20, durationUnit: 'minutes', plannedNotes: 'vdot_threshold' })];
  const grown = withSets(steps, 2);
  assert.deepEqual(grown.map((item) => [item.stepType, item.durationValue, item.durationUnit]), [['run', 20, 'minutes'], ['recover', 3, 'minutes'], ['run', 20, 'minutes']]);
});

test('a rest between sets belongs to the set before it: the table always shows the structure', () => {
  const run = (value: number, notes = 'vdot_10k') => step({ stepType: 'run', durationValue: value, durationUnit: 'minutes', plannedNotes: notes });
  const float = () => step({ stepType: 'recover', durationValue: 1, durationUnit: 'minutes' });
  const pyramid = [1, 2, 3, 2, 1].flatMap((value) => [run(value), float()]);
  const sets = mainSets(pyramid);
  assert.equal(sets.length, 5);
  assert.ok(sets.slice(0, -1).every((set) => set.after?.stepType === 'recover'));
  assert.equal(sets.at(-1)?.after, null);
  // Floats between them: sets, not a progression's stages.
  assert.equal(isStageSequence(sets), false);
  assert.ok(recipeCard(pyramid).mains.slice(0, -1).every((block) => block.after !== ''));
  // A progression's stages have nothing between them.
  assert.equal(isStageSequence(mainSets([run(10, 'vdot_marathon'), run(10, 'vdot_threshold')])), true);
});

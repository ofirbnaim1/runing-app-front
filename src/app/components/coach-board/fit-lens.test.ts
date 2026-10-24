import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthletePaceAnchors, WorkoutStep } from '../../api/planning-contracts.ts';
import { clampLensHeight, groupLensRows, lensColumns, lensFooter, lensRow, readLensSize, LENS_SIZE_KEY, type LensRowInput } from './fit-lens.ts';

const vdot50: AthletePaceAnchors = {
  vdot: 50, isProvisional: false, easy: 325, easyFast: 292, marathon: 257, half: 260, tenK: 248, fiveK: 240,
  threshold: 244, interval: 224, repetition: 208,
};
const vdot40: AthletePaceAnchors = {
  vdot: 40, isProvisional: false, easy: 390, easyFast: 350, marathon: 310, half: 300, tenK: 290, fiveK: 280,
  threshold: 285, interval: 262, repetition: 245,
};

let counter = 0;
function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  counter += 1;
  return {
    stepKey: `s${counter}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1,
    durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...overrides,
  };
}

const intervals = [
  step({ stepType: 'warmup', durationValue: 2, plannedNotes: 'vdot_easy' }),
  step({
    stepType: 'repeat', repeatCount: 5, children: [
      step({ durationValue: 1500, durationUnit: 'meters', plannedNotes: 'vdot_interval' }),
      step({ stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds', plannedNotes: 'vdot_easy' }),
    ],
  }),
  step({ stepType: 'cooldown', durationValue: 2, plannedNotes: 'vdot_easy' }),
];

function input(overrides: Partial<LensRowInput>): LensRowInput {
  return {
    athlete: { athleteId: 'a', name: 'Dana', pace: { anchors: vdot50 } },
    steps: intervals,
    workoutType: 'interval',
    date: '2026-10-21',
    skipped: false,
    unavailable: false,
    assignments: [],
    week: { targetKm: 40, plannedQualityKm: 20, plannedAutofillKm: 10, unplannedKm: 0 },
    previousWeekKm: 40,
    ...overrides,
  };
}

test('lens columns: one per segment, the main block flagged, repeats kept', () => {
  const columns = lensColumns(intervals);
  assert.deepEqual(columns.map((column) => [column.part, column.repeats, column.main]), [
    ['warmup', 1, false], ['main', 5, true], ['recovery', 5, false], ['cooldown', 1, false],
  ]);
});

test('a distance segment shows its time, a time segment its distance, at the athlete own pace', () => {
  const row = lensRow(input({}));
  assert.equal(row.status, 'ok');
  assert.equal(row.cells[1].show, 'time');
  assert.equal(row.cells[1].pace, 224);
  assert.equal(row.cells[1].seconds, 336);
  assert.equal(row.cells[2].show, 'distance');
  assert.ok((row.cells[2].meters ?? 0) > 250);
  assert.ok(row.meters != null && row.meters > 11000);
  assert.ok(row.week && row.week.beforeKm === 30 && row.week.afterKm > 41);
});

test('warnings: over the weekly target, an unavailable day, and none for a skipped row', () => {
  assert.ok(lensRow(input({ week: { targetKm: 34, plannedQualityKm: 20, plannedAutofillKm: 10, unplannedKm: 0 } })).warnings.includes('over_target'));
  assert.ok(!lensRow(input({})).warnings.includes('over_target'));
  const unavailable = lensRow(input({ unavailable: true }));
  assert.equal(unavailable.warnings[0], 'unavailable');
  const skipped = lensRow(input({ skipped: true }));
  assert.equal(skipped.status, 'skipped');
  assert.deepEqual(skipped.warnings, []);
});

test('a workout already on the board leaves the week as is', () => {
  const row = lensRow(input({ alreadyInWeek: true }));
  assert.equal(row.week?.afterKm, row.week?.beforeKm);
  assert.ok(!row.warnings.includes('over_target'));
});

test('no VDOT: shown by time, no paces', () => {
  const row = lensRow(input({ athlete: { athleteId: 'b', name: 'Noa' } }));
  assert.equal(row.status, 'noPaces');
  assert.equal(row.cells[1].pace, null);
});

test('footer ranges leave skipped rows out', () => {
  const rows = [
    lensRow(input({})),
    lensRow(input({ athlete: { athleteId: 'b', name: 'Noa', pace: { anchors: vdot40 } } })),
    lensRow(input({ athlete: { athleteId: 'c', name: 'Gil', pace: { anchors: { ...vdot50, interval: 150 } } }, skipped: true })),
  ];
  const footer = lensFooter(rows, 4);
  assert.deepEqual(footer.paces[1], { low: 224, high: 262 });
});

test('rows group by training group; the rest come last', () => {
  const rows = ['a', 'b', 'c'].map((id) => lensRow(input({ athlete: { athleteId: id, name: id, pace: { anchors: vdot50 } } })));
  const groups = groupLensRows(rows, [{ groupId: 'g1', name: 'Fast', memberAthleteIds: ['b'] }], 'Other');
  assert.deepEqual(groups.map((group) => [group.label, group.rows.map((row) => row.athleteId)]), [['Fast', ['b']], ['Other', ['a', 'c']]]);
  assert.equal(groupLensRows(rows, [], 'Other')[0].label, '');
});

test('lens size is remembered; a bad value falls back to normal; the height is clamped', () => {
  assert.equal(readLensSize({ getItem: (key) => (key === LENS_SIZE_KEY ? 'window' : null) }), 'window');
  assert.equal(readLensSize({ getItem: () => 'huge' }), 'normal');
  assert.equal(readLensSize(null), 'normal');
  assert.equal(clampLensHeight(50, 1000), 140);
  assert.equal(clampLensHeight(2000, 1000), 850);
});

test('an athlete picked without a day (hard workout) computes the row instead of crashing', () => {
  const row = lensRow(input({ date: '', workoutType: 'intervals', assignments: [{ assignedWorkoutId: 'x', scheduledDate: '2026-10-20', workoutType: 'intervals', status: 'assigned' }] as LensRowInput['assignments'] }));
  assert.equal(row.status, 'ok');
  assert.ok(!row.warnings.includes('hard_next_to_hard'));
});

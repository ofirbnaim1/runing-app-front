import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRail, filedPlace, narrowRail, orderGroupRows, repChoices, searchRail } from './library-rail-model.ts';
import { catalogCell } from './workout-catalog.ts';
import { formsOfType } from './workout-catalog-forms.ts';

const form = formsOfType('intervals').find((one) => one.group === 'd1000')!;
const cell = catalogCell(form);
const saved = { templateId: 't1', name: cell.code, code: cell.code, workoutType: 'intervals', steps: cell.steps, updatedAt: '2026-10-27', folderId: '' };
const old = { templateId: 't2', name: 'old', code: 'X', workoutType: 'intervals', steps: cell.steps, folderId: 'arch' };
const folders = [{ folderId: 'arch', name: 'ארכיון · מבנה ישן' }];

test('saved workouts are filed by their main block; the shape they match is not offered again', () => {
  const rail = buildRail([saved, old] as never, folders);
  const intervals = rail.find((one) => one.type === 'intervals')!;
  assert.equal(intervals.savedCount, 1);
  const group = intervals.groups.find((one) => one.id === 'd1000')!;
  assert.equal(group.saved[0].template.templateId, 't1');
  assert.ok(!group.bases.some((base) => base.cell.code === cell.code));
  assert.deepEqual(intervals.old.map((one) => one.templateId), ['t2']);
  assert.match(filedPlace(group.saved[0].cls), /›/);
});

test('search, exact reps and narrowing', () => {
  const intervals = buildRail([saved] as never).find((one) => one.type === 'intervals')!;
  assert.ok(repChoices(intervals).some((one) => one.rep === 'd1000'));
  const only = narrowRail(intervals.groups, { rep: 'd1000' });
  assert.ok(only.every((group) => [...group.saved, ...group.bases].every((row) => row.cls.rep === 'd1000')));
  assert.equal(searchRail(intervals, 'zzzz').length, 0);
});

test('a group is ordered easiest first: level, then fewer reps, the shorter rep and the shorter workout', () => {
  const row = (key: string, level: 'beginner' | 'intermediate' | 'advanced' | null, reps: number, rep: string, km: number) => ({ key, level, km, cls: { reps, rep } });
  const rows = [
    row('adv', 'advanced', 3, 'd400', 6),
    row('none', null, 1, 'd400', 4),
    row('int-6x400', 'intermediate', 6, 'd400', 8),
    row('int-5x800', 'intermediate', 5, 'd800', 9),
    row('int-5x400-long', 'intermediate', 5, 'd400', 9),
    row('int-5x400-short', 'intermediate', 5, 'd400', 7),
    row('beg', 'beginner', 8, 'd400', 10),
  ];
  const order = orderGroupRows(rows, (one) => one.level, (one) => one.km).map((one) => one.key);
  assert.deepEqual(order, ['beg', 'int-5x400-short', 'int-5x400-long', 'int-5x800', 'int-6x400', 'adv', 'none']);
});

test('progressions are ordered by their steps, then the main part: PROG·12K[5] after the 3-step 12K (owner 2026-11-02)', () => {
  const run = (km: number, pace: string) => ({ stepType: 'run', durationKind: 'distance', durationValue: km, durationUnit: 'km', plannedNotes: pace });
  const ends = (main: object[]) => [
    { stepType: 'warmup', durationValue: 20, durationUnit: 'minutes', plannedNotes: 'vdot_easy' },
    { stepType: 'repeat', durationUnit: 'repeat', repeatCount: 4, children: [
      { stepType: 'run', durationValue: 100, durationUnit: 'meters', plannedNotes: 'vdot_repetition' },
      { stepType: 'recover', durationValue: 1, durationUnit: 'minutes', plannedNotes: '' },
    ] },
    ...main,
    { stepType: 'cooldown', durationValue: 10, durationUnit: 'minutes', plannedNotes: 'vdot_easy' },
  ];
  const template = (templateId: string, main: object[]) => ({ templateId, name: templateId, code: templateId, workoutType: 'progression', steps: ends(main), folderId: '' });
  const five = template('PROG·12K[5]', [run(8, 'vdot_threshold+15s'), run(1, 'vdot_threshold+10s'), run(1, 'vdot_threshold+5s'), run(1, 'vdot_threshold'), run(1, 'vdot_threshold-5s')]);
  const threeLong = template('PROG·4K@E›4K@M›4K@T', [run(4, 'vdot_easy'), run(4, 'vdot_marathon'), run(4, 'vdot_threshold')]);
  // 2 km steps at the same pace in a row are one step: 4K@E›6K@M›4K@T has 3.
  const threeLonger = template('PROG·4K@E›6K@M›4K@T', [run(2, 'vdot_easy'), run(2, 'vdot_easy'), run(2, 'vdot_marathon'), run(2, 'vdot_marathon'), run(2, 'vdot_marathon'), run(2, 'vdot_threshold'), run(2, 'vdot_threshold')]);
  const two = template('PROG·4K@M›4K@T', [run(4, 'vdot_marathon'), run(4, 'vdot_threshold')]);
  const rows = buildRail([five, threeLonger, threeLong, two] as never).find((one) => one.type === 'progression')!
    .groups.flatMap((group) => group.saved);
  assert.deepEqual(Object.fromEntries(rows.map((row) => [row.template.templateId, row.cls.stages])),
    { 'PROG·4K@M›4K@T': 2, 'PROG·4K@E›4K@M›4K@T': 3, 'PROG·4K@E›6K@M›4K@T': 3, 'PROG·12K[5]': 5 });
  // Same level and the same total for all: steps first, then the main part, never the order they were saved in.
  const order = orderGroupRows(rows, () => 'intermediate', () => 18.6).map((row) => row.template.templateId);
  assert.deepEqual(order, ['PROG·4K@M›4K@T', 'PROG·4K@E›4K@M›4K@T', 'PROG·4K@E›6K@M›4K@T', 'PROG·12K[5]']);
});

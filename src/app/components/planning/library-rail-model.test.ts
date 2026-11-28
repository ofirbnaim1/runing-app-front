import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { workoutLevel } from '../coach-board/week-proposal.ts';
import { buildRail, countLevels, filedPlace, narrowRail, noRepGroups, orderGroupRows, repChoices, searchRail } from './library-rail-model.ts';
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

test('every interval workout sits behind a chip: its rep length, "ladder and pyramid" or "combined" (owner 2026-11-28)', () => {
  const intervals = buildRail([] as never).find((one) => one.type === 'intervals')!;
  const groups = noRepGroups(intervals);
  assert.deepEqual(groups.map((one) => one.id), ['ladder', 'mixed']);
  const picks = [...repChoices(intervals).map((one) => ({ rep: one.rep })), ...groups.map((one) => ({ group: one.id }))];
  const behind = new Set(picks.flatMap((pick) => narrowRail(intervals.groups, pick).flatMap((group) => [...group.saved, ...group.bases].map((row) => row.key))));
  const all = intervals.groups.flatMap((group) => [...group.saved, ...group.bases].map((row) => row.key));
  assert.deepEqual(all.filter((key) => !behind.has(key)), []);
  const ladder = narrowRail(intervals.groups, { group: 'ladder' }).flatMap((group) => group.bases.map((row) => row.form.id));
  assert.ok(ladder.includes('int-pyramid') && ladder.includes('int-time-pyramid'));
  const browser = readFileSync(new URL('./LibraryRailBrowser.tsx', import.meta.url), 'utf8');
  assert.match(browser, /noRepGroups\(railType\)/);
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

test('progressions are ordered by their main part alone, steps do not count (owner 2026-11-02)', () => {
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
  const twelve = template('PROG·4K@E›4K@M›4K@T', [run(4, 'vdot_easy'), run(4, 'vdot_marathon'), run(4, 'vdot_threshold')]);
  const fourteen = template('PROG·4K@E›6K@M›4K@T', [run(4, 'vdot_easy'), run(6, 'vdot_marathon'), run(4, 'vdot_threshold')]);
  const eight = template('PROG·4K@M›4K@T', [run(4, 'vdot_marathon'), run(4, 'vdot_threshold')]);
  // A repeated progression: 2 × 6 km = 12 km of main part, it sits with the other 12 km ones, not after them all.
  const repeated = template('PROG·2×(2K@M+2K@HM+2K@T+3m)', [{ stepType: 'repeat', durationUnit: 'repeat', repeatCount: 2, children: [
    run(2, 'vdot_marathon'), run(2, 'vdot_half_marathon'), run(2, 'vdot_threshold'), { stepType: 'recover', durationKind: 'time', durationValue: 3, durationUnit: 'minutes', plannedNotes: '' },
  ] }]);
  const rows = buildRail([fourteen, five, repeated, twelve, eight] as never).find((one) => one.type === 'progression')!
    .groups.flatMap((group) => group.saved);
  const total: Record<string, number> = { 'PROG·4K@M›4K@T': 16, 'PROG·12K[5]': 18.6, 'PROG·4K@E›4K@M›4K@T': 18.7, 'PROG·2×(2K@M+2K@HM+2K@T+3m)': 19.7, 'PROG·4K@E›6K@M›4K@T': 20.6 };
  const order = orderGroupRows(rows, () => 'intermediate', (row) => total[row.template.templateId]).map((row) => row.template.templateId);
  assert.deepEqual(order, ['PROG·4K@M›4K@T', 'PROG·12K[5]', 'PROG·4K@E›4K@M›4K@T', 'PROG·2×(2K@M+2K@HM+2K@T+3m)', 'PROG·4K@E›6K@M›4K@T']);
});

test('the rail counts every workout a type shows: saved and the catalog shapes not saved yet (owner 2026-11-02)', () => {
  const intervals = buildRail([saved] as never).find((one) => one.type === 'intervals')!;
  const shown = intervals.groups.reduce((sum, group) => sum + group.saved.length + group.bases.length, 0);
  assert.equal(intervals.savedCount, 1);
  assert.equal(intervals.totalCount, shown);
  assert.ok(intervals.totalCount > 1);
  const browser = readFileSync(new URL('./LibraryRailBrowser.tsx', import.meta.url), 'utf8');
  assert.match(browser, /g-rl-type-count g-num">\{one\.totalCount\}/);
});

test('a level chip counts only the rows the group or rep chip shows, so tapping it never lists nothing (owner 2026-11-08)', () => {
  // Library › פארטלק › "קבוע מהיר/צף" showed "מתקדמים 5" over an empty list: the 5 were in other groups.
  const levelOf = (row: { cls: { type: string }; kind: string }) =>
    workoutLevel(row.cls.type, (row as { cell?: { steps: unknown } }).cell?.steps as never, {});
  let checked = 0;
  for (const railType of buildRail([] as never)) {
    const picks = railType.type === 'intervals'
      ? [...repChoices(railType).map((one) => ({ rep: one.rep })), ...noRepGroups(railType).map((one) => ({ group: one.id }))]
      : railType.groups.map((group) => ({ group: group.id }));
    for (const pick of [{}, ...picks]) {
      const shown = narrowRail(railType.groups, pick);
      const rows = shown.flatMap((group) => [...group.saved, ...group.bases]);
      for (const [level, count] of countLevels(shown, levelOf)) {
        assert.ok(count > 0);
        assert.equal(rows.filter((row) => levelOf(row) === level).length, count, `${railType.type} ${JSON.stringify(pick)} ${level}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 20);
  const browser = readFileSync(new URL('./LibraryRailBrowser.tsx', import.meta.url), 'utf8');
  assert.match(browser, /countLevels\(narrowed,/);
});

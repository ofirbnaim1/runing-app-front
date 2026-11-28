import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyWorkout, mainSteps, repsBucket, volumeBucket } from './library-groups.ts';
import { catalogCell, d, n, s } from './workout-catalog.ts';
import { CATALOG_FORMS, catalogForm } from './workout-catalog-forms.ts';

const cellOf = (id: string, params = {}) => {
  const form = catalogForm(id);
  assert.ok(form, id);
  return { form, cell: catalogCell(form, params) };
};

test('every catalog shape classifies back into its own group', () => {
  const misses = CATALOG_FORMS.flatMap((form) => {
    const cell = catalogCell(form);
    const found = classifyWorkout(form.type, cell.steps, cell.code, form.named).group;
    return found === form.group ? [] : [`${form.id}: ${form.group} ≠ ${found}`];
  });
  assert.deepEqual(misses, []);
});

test('400s at 5K pace: rep, anchor, count, rest and family', () => {
  const { cell } = cellOf('int-d400', { reps: n(8), rest: s(90) });
  const found = classifyWorkout('intervals', cell.steps, cell.code);
  assert.equal(found.group, 'd400');
  assert.equal(found.rep, 'd400');
  assert.equal(found.reps, 8);
  assert.equal(found.rest, 't90');
  assert.equal(found.repsBucket, 'r8');
  assert.equal(found.family, `intervals|d400|d400|${found.anchor}`);
  assert.ok(found.anchor);
});

test('the same rep at another count or rest is the same family', () => {
  const a = cellOf('int-d400', { reps: n(6), rest: s(60) }).cell;
  const b = cellOf('int-d400', { reps: n(12), rest: s(120) }).cell;
  assert.equal(classifyWorkout('intervals', a.steps).family, classifyWorkout('intervals', b.steps).family);
});

test('the main part sets the warm-up, its Strides and the cool-down aside', () => {
  const { cell } = cellOf('tmp-cont-time');
  const main = mainSteps(cell.steps);
  assert.ok(main.every((step) => step.stepType !== 'warmup' && step.stepType !== 'cooldown'));
  assert.ok(main.length < cell.steps.length - 1);
});

test('a session that fits no sub-group lands in Combined', () => {
  const { cell } = cellOf('int-d400');
  const tempo = cellOf('tmp-cont-time').cell;
  const odd = [...cell.steps.slice(0, -1), ...mainSteps(tempo.steps), cell.steps[cell.steps.length - 1]];
  assert.equal(classifyWorkout('intervals', odd).group, 'mixed');
});

test('interval ladders, pyramids and cut-downs have their own group; up-and-down combos stay Combined (owner 2026-11-28)', () => {
  for (const id of ['int-ladder', 'int-pyramid', 'int-cutdown', 'int-time-pyramid', 'int-time-ladder']) {
    const { cell } = cellOf(id);
    assert.equal(classifyWorkout('intervals', cell.steps, cell.code).group, 'ladder', id);
    const sets = cellOf(id, { sets: n(2) }).cell;
    assert.equal(classifyWorkout('intervals', sets.steps, sets.code).group, 'ladder', `${id} in sets`);
  }
  for (const id of ['int-1k-400', 'int-michigan']) {
    const { cell } = cellOf(id);
    assert.equal(classifyWorkout('intervals', cell.steps, cell.code).group, 'mixed', id);
  }
  // A pyramid built by hand as blocks: 2×400, 2×800, 2×400.
  const { cell } = cellOf('int-d400');
  const block = (meters: number) => ({ stepType: 'repeat', durationUnit: 'repeat', repeatCount: 2, children: [
    { stepType: 'run', durationValue: meters, durationUnit: 'meters', plannedNotes: 'vdot_interval' },
    { stepType: 'recover', durationValue: 90, durationUnit: 'seconds', plannedNotes: '' },
  ] });
  const byHand = [cell.steps[0], block(400), block(800), block(400), cell.steps[cell.steps.length - 1]];
  assert.equal(classifyWorkout('intervals', byHand as never).group, 'ladder');
});

test('races group by distance', () => {
  assert.equal(classifyWorkout('race', cellOf('rce-5000').cell.steps).group, 'mid');
  void d;
});

test('buckets', () => {
  assert.deepEqual([3, 4, 5, 6, 8, 10, 12, 13, 20].map(repsBucket), ['r4', 'r4', 'r6', 'r6', 'r8', 'r10', 'r12', 'r13', 'r13']);
  assert.deepEqual([2, 3, 4.5, 6, 8.9, 9.5].map(volumeBucket), ['v3', 'v3', 'v5', 'v7', 'v9', 'v10']);
});

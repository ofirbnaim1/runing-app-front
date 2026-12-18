import assert from 'node:assert/strict';
import test from 'node:test';
import { TYPE_GROUPS } from './library-groups.ts';
import { catalogCell, cellKey, d, formMatrix, m, n, otherToken, parseCellKey, s, type CatalogForm } from './workout-catalog.ts';
import { CATALOG_FORMS, catalogForm, formsOfType } from './workout-catalog-forms.ts';
import { WORKOUT_TYPE_VALUES, type OfferedWorkoutType } from './workout-code.ts';

const form = (id: string): CatalogForm => {
  const found = catalogForm(id);
  assert.ok(found, `form ${id}`);
  return found;
};

test('every type offers at least 20 shapes (hills 14: no climb over a minute)', () => {
  WORKOUT_TYPE_VALUES.forEach((type) => {
    assert.ok(formsOfType(type as OfferedWorkoutType).length >= (type === 'hills' ? 14 : 20), `${type}: ${formsOfType(type as OfferedWorkoutType).length}`);
  });
});

test('form ids are unique and every form sits in a group of its type', () => {
  assert.equal(new Set(CATALOG_FORMS.map((item) => item.id)).size, CATALOG_FORMS.length);
  CATALOG_FORMS.forEach((item) => {
    assert.ok(TYPE_GROUPS[item.type].some((group) => group.id === item.group), `${item.id} → ${item.group}`);
    if (item.twin) assert.ok(catalogForm(item.twin), `${item.id} twin ${item.twin}`);
  });
});

test('every axis but a variant or an anchor choice has an "other" chip', () => {
  CATALOG_FORMS.forEach((item) => {
    [item.rows, ...(item.cols ? [item.cols] : []), ...item.chips].forEach((axis) => {
      if (axis.kind === 'variant') return;
      assert.ok(axis.other, `${item.id}.${axis.key}`);
    });
  });
});

test('every default cell and every matrix cell builds a code and a positive km', () => {
  CATALOG_FORMS.forEach((item) => {
    const cell = catalogCell(item);
    assert.ok(cell.code.length > 0, `${item.id} code`);
    assert.ok(cell.km > 0 && Number.isFinite(cell.km), `${item.id} km ${cell.km}`);
    assert.ok(cell.mainKm > 0 && cell.mainKm <= cell.km + 0.01, `${item.id} main km ${cell.mainKm}`);
    formMatrix(item).flat().forEach((one) => assert.ok(one.km > 0 && Number.isFinite(one.km), `${one.key}`));
  });
});

test('quality sessions get the warm-up with Strides and the cool-down; easy runs do not', () => {
  const tempo = catalogCell(form('tmp-cont-time'));
  assert.equal(tempo.steps[0].stepType, 'warmup');
  assert.equal(tempo.steps[1].stepType, 'repeat');
  assert.equal(tempo.steps.at(-1)?.stepType, 'cooldown');
  const easyRun = catalogCell(form('esy-time'));
  assert.ok(easyRun.steps.every((step) => step.stepType !== 'warmup'));
  assert.ok(!form('esy-time').boardOnly);
  assert.ok(!form('rcv-time').boardOnly);
});

test('every progression gets the warm-up, even one that starts easy', () => {
  assert.equal(catalogCell(form('prg-m-to-t')).steps[0].stepType, 'warmup');
  assert.equal(catalogCell(form('prg-e-t')).steps[0].stepType, 'warmup');
  assert.equal(catalogCell(form('prg-e-t')).steps.at(-1)?.stepType, 'cooldown');
});

test('Daniels caps: 30m straight at T, a 50m recovery run, 80m of 5K fartlek, a 40 km long run', () => {
  assert.ok(catalogCell(form('tmp-cont-time'), { duration: m(30) }).cap);
  assert.equal(catalogCell(form('tmp-cont-time'), { duration: m(20) }).cap, null);
  assert.ok(catalogCell(form('rcv-time'), { duration: m(50) }).cap);
  assert.equal(catalogCell(form('rcv-time'), { duration: m(35) }).cap, null);
  assert.ok(catalogCell(form('frt-60-60'), { duration: m(80), pace: 'a5K' }).cap);
  assert.ok(catalogCell(form('lng-dist'), { distance: d(40000) }).cap);
  assert.equal(catalogCell(form('lng-dist'), { distance: d(24000) }).cap, null);
});

test('an I-pace progression stage over 3 km is beyond Daniels', () => {
  assert.equal(catalogCell(form('prg-distance'), { distance: d(14000), end: 'vI', stages: n(3) }).cap, null);
  assert.ok(catalogCell(form('prg-distance'), { distance: d(30000), end: 'vI', stages: n(3) }).cap);
});

test('cruise reps: 8 km of T in 1K reps is 8 reps with 1m rest', () => {
  const block = catalogCell(form('tmp-cruise-dist'), { rep: d(1000), volume: d(8000) }).steps.find((step) => step.stepType === 'repeat' && step.repeatCount === 8);
  assert.ok(block);
  const rest = block.children?.[1];
  assert.equal(Number(rest?.durationValue) * (rest?.durationUnit === 'minutes' ? 60 : 1), 60);
});

test('the "other" chip types any value inside its range, and refuses outside it', () => {
  const rows = form('frt-free').rows;
  assert.equal(otherToken(rows, 80, 'min'), m(80));
  assert.equal(otherToken(rows, 9999, 'min'), null);
  assert.equal(otherToken(form('int-d400').rows, 7, 'count'), n(7));
});

test('cell keys round-trip', () => {
  const item = form('int-d400');
  const key = cellKey(item, { reps: n(8), rest: s(90) });
  const parsed = parseCellKey(key);
  assert.equal(parsed?.formId, 'int-d400');
  assert.equal(catalogCell(item, parsed?.params).key, key);
});

test('hill shapes offer no climb over a minute (250 m by distance), no continuous hills run, owner 2026-11-28', () => {
  const reps = formsOfType('hills').filter((item) => /^hil-[td]\d+$/.test(item.id));
  assert.equal(reps.length, 10);
  reps.forEach((item) => {
    const rep = item.defaults.rep;
    assert.ok(Number(rep.slice(1)) <= (rep.startsWith('d') ? 250 : 60), `${item.id} ${rep}`);
  });
  ['hil-continuous', 'hil-t75', 'hil-t90', 'hil-t120', 'hil-t180', 'hil-t240', 'hil-t300', 'hil-d300', 'hil-d400', 'hil-d800'].forEach((id) => assert.equal(catalogForm(id), null, id));
  // The named shapes too: every climb length they offer, and every step of a default cell.
  ['hil-kenyan', 'hil-flat'].forEach((id) => form(id).cols?.values.forEach((value) => assert.ok(Number(value.slice(1)) <= 60, `${id} ${value}`)));
  const climbs = (steps: ReadonlyArray<{ stepType?: string; durationValue?: number | null; durationUnit?: string | null; children?: unknown }>): number[] =>
    steps.flatMap((step) => (step.stepType === 'repeat' ? climbs((step.children ?? []) as never) : step.stepType === 'run' && step.durationUnit !== 'meters' && step.durationUnit !== 'km' ? [Number(step.durationValue) * (step.durationUnit === 'minutes' ? 60 : 1)] : []));
  formsOfType('hills').forEach((item) => {
    assert.ok(Math.max(0, ...climbs(catalogCell(item).steps as never)) <= 60, item.id);
  });
});

test('short versions for beginners: 4×400, fartlek by feel from 8m, hill sprints from 4', () => {
  assert.equal(form('int-d400').rows.values[0], n(4));
  assert.equal(form('frt-free').rows.values[0], m(8));
  assert.equal(form('hil-t10').rows.values[0], n(4));
  assert.equal(form('hil-sprints-strides').rows.values[0], n(4));
});

test('easy and long runs go by the easy heart rate; a faster finish, Strides and offsets keep their pace', () => {
  const notes = (form: string, params = {}) => {
    const out: string[] = [];
    const walk = (list: ReadonlyArray<{ stepType: string; plannedNotes?: string | null; children?: unknown[] | null }>) => list.forEach((step) => {
      if (step.stepType === 'repeat') walk((step.children ?? []) as never);
      else if (step.stepType === 'run') out.push(step.plannedNotes ?? '');
    });
    walk(catalogCell(catalogForm(form)!, params).steps as never);
    return out;
  };
  for (const id of formsOfType('easy').concat(formsOfType('long')).map((form) => form.id)) {
    assert.ok(!notes(id).includes('vdot_easy'), `${id} still runs at easy pace`);
  }
  assert.deepEqual(notes('esy-dist'), ['hr easy']);
  assert.deepEqual(notes('lng-dist'), ['hr easy']);
  assert.deepEqual(notes('lng-finish-m'), ['hr easy', 'vdot_marathon']);
  assert.deepEqual(notes('esy-time-strides').slice(0, 1), ['hr easy']);
  assert.ok(notes('esy-time-strides').slice(1).every((value) => value !== 'hr easy'));
  assert.deepEqual(notes('esy-lower'), ['vdot_easy+20s']);
  // The code stays the same: the name never carried the easy pace.
  assert.equal(catalogCell(catalogForm('lng-dist')!, { distance: d(20000), strides: n(0) }).code, 'LONG·20K');
});

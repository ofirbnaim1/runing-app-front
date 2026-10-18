import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  ALL_REGION_CODES,
  BACK_GEOMETRY,
  BACK_REGION_CODES,
  FRONT_GEOMETRY,
  FRONT_REGION_CODES,
  PAIN_POINTS_MAX,
  canAddPainPoint,
  describePainPoint,
  normalizePainPoints,
  regionLabel,
  regionSide,
  setPainLevel,
  togglePainPoint,
} from './bodyMap.ts';

test('the contract lists 23 front and 21 back codes and every one has a Hebrew label', () => {
  assert.equal(FRONT_REGION_CODES.length, 23);
  assert.equal(BACK_REGION_CODES.length, 21);
  assert.equal(new Set(ALL_REGION_CODES).size, 42);
  setLang('he');
  try {
    for (const code of ALL_REGION_CODES) {
      assert.match(regionLabel(code), /[א-ת]/, `${code} has a Hebrew label`);
    }
  } finally {
    setLang('en');
  }
});

test('left and right are the athlete side, whatever the view', () => {
  setLang('he');
  try {
    assert.equal(regionLabel('knee_l'), 'ברך שמאל');
    assert.equal(regionLabel('knee_r'), 'ברך ימין');
    assert.equal(regionLabel('scapula_l'), 'שכמה שמאל');
    assert.equal(regionLabel('achilles_r'), 'אכילס ימין');
    assert.equal(regionLabel('forearm_l'), 'אמה שמאל');
    assert.equal(regionLabel('no_such_area'), 'אזור אחר');
    assert.equal(describePainPoint({ region: 'knee_l', level: 2 }), 'ברך שמאל · בינוני');
    assert.equal(describePainPoint({ region: 'achilles_l' }), 'אכילס שמאל');
  } finally {
    setLang('en');
  }
});

test('geometry: the athlete right is drawn on the screen left in the front view and on the screen right in the back view', () => {
  const centre = (code: string, geometry: typeof FRONT_GEOMETRY) => {
    const shape = geometry.find((entry) => entry.code === code)!.shape;
    return shape.kind === 'ellipse' ? shape.cx : shape.x + shape.width / 2;
  };
  for (const base of ['shoulder', 'upper_arm', 'forearm', 'hand', 'quad', 'knee', 'shin', 'ankle', 'foot']) {
    assert.ok(centre(`${base}_r`, FRONT_GEOMETRY) < 100, `front ${base}_r on the screen left`);
    assert.ok(centre(`${base}_l`, FRONT_GEOMETRY) > 100, `front ${base}_l on the screen right`);
  }
  for (const base of ['scapula', 'glute', 'triceps', 'forearm', 'hamstring', 'popliteal', 'calf', 'achilles', 'heel']) {
    assert.ok(centre(`${base}_r`, BACK_GEOMETRY) > 100, `back ${base}_r on the screen right`);
    assert.ok(centre(`${base}_l`, BACK_GEOMETRY) < 100, `back ${base}_l on the screen left`);
  }
  assert.equal(FRONT_GEOMETRY.length, 23);
  assert.equal(BACK_GEOMETRY.length, 21);
  assert.deepEqual(FRONT_GEOMETRY.map((entry) => entry.code).sort(), [...FRONT_REGION_CODES].sort());
  assert.deepEqual(BACK_GEOMETRY.map((entry) => entry.code).sort(), [...BACK_REGION_CODES].sort());
  assert.equal(regionSide('knee_l'), 'l');
  assert.equal(regionSide('chest'), null);
});

test('at most five areas can be marked; a sixth tap is ignored and a marked area toggles off', () => {
  assert.equal(PAIN_POINTS_MAX, 5);
  let points = [] as ReturnType<typeof togglePainPoint>;
  for (const code of ['knee_l', 'knee_r', 'head', 'chest', 'calf_l']) points = togglePainPoint(points, code);
  assert.equal(points.length, 5);
  assert.equal(canAddPainPoint(points), false);
  assert.deepEqual(togglePainPoint(points, 'neck'), points);
  const fewer = togglePainPoint(points, 'head');
  assert.equal(fewer.length, 4);
  assert.equal(canAddPainPoint(fewer), true);
  assert.equal(normalizePainPoints(Array.from({ length: 8 }, (_, i) => ({ region: `r${i}` }))).length, 5);
});

test('intensity is optional and only 1-3 is kept; duplicates are dropped', () => {
  const points = setPainLevel([{ region: 'knee_l' }, { region: 'head' }], 'knee_l', 3);
  assert.deepEqual(points, [{ region: 'knee_l', level: 3 }, { region: 'head' }]);
  assert.deepEqual(setPainLevel(points, 'knee_l', null)[0], { region: 'knee_l' });
  assert.deepEqual(normalizePainPoints([{ region: 'head', level: 9 as never }, { region: 'head', level: 1 }]), [{ region: 'head' }]);
  assert.deepEqual(normalizePainPoints(undefined), []);
});

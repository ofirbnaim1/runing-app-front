import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { buildRail } from './library-rail-model.ts';
import { organizedType } from './library-organize.ts';
import { STRUCTURE_TYPES, structuralWorkoutType, withStructuralType } from './library-structure-type.ts';
import { catalogCell, formMatrix } from './workout-catalog.ts';
import { CATALOG_FORMS } from './workout-catalog-forms.ts';
import { workoutTypePrefix } from './workout-code.ts';

// Owner 2026-12-13: "I open fartlek and see intervals, I open intervals and see fartlek". A workout's type follows
// its main block, never its name; these cases are real Library workouts that sat in the wrong type.

let key = 0;
const leaf = (stepType: string, kind: 'time' | 'distance', value: number, unit: string, notes = ''): WorkoutStep => ({
  stepKey: `k${key++}`, stepType, advancementType: 'automatic', durationKind: kind, durationValue: value, durationUnit: unit,
  plannedNotes: notes, repeatCount: null, children: [],
} as WorkoutStep);
const run = (value: number, unit: 'minutes' | 'seconds' | 'meters' | 'km', notes: string) =>
  leaf('run', unit === 'minutes' || unit === 'seconds' ? 'time' : 'distance', value, unit, notes);
const rec = (value: number, unit: 'minutes' | 'seconds' | 'meters' | 'km', notes = '') =>
  leaf('recover', unit === 'minutes' || unit === 'seconds' ? 'time' : 'distance', value, unit, notes);
const repeat = (count: number, children: WorkoutStep[]): WorkoutStep => ({
  stepKey: `k${key++}`, stepType: 'repeat', advancementType: 'automatic', durationKind: 'repeat', durationValue: null,
  durationUnit: 'repeat', plannedNotes: '', repeatCount: count, children,
} as WorkoutStep);
const wrap = (...main: WorkoutStep[]) => [
  leaf('warmup', 'time', 20, 'minutes', 'vdot_easy'),
  repeat(4, [run(100, 'meters', 'vdot_repetition'), rec(1, 'minutes')]),
  ...main,
  leaf('cooldown', 'time', 10, 'minutes', 'vdot_easy'),
];

test('reps with a jog between them are intervals, even when saved as a fartlek (FRTK·8×(3m@T/1m@E))', () => {
  assert.equal(structuralWorkoutType('fartlek', wrap(repeat(8, [run(3, 'minutes', 'vdot_threshold'), rec(1, 'minutes', 'easy')]))), 'intervals');
  assert.equal(structuralWorkoutType('fartlek', wrap(repeat(10, [run(1, 'minutes', 'vdot_interval'), rec(1, 'minutes')]))), 'intervals');
});

test('a float at a medium pace makes a fartlek, also when saved as intervals (INTV·10×(45s@fast+30s@medium))', () => {
  assert.equal(structuralWorkoutType('intervals', wrap(repeat(10, [run(45, 'seconds', 'fast'), rec(30, 'seconds', 'medium')]))), 'fartlek');
  assert.equal(structuralWorkoutType('fartlek', wrap(repeat(6, [run(1, 'km', 'vdot_threshold'), rec(1, 'km', 'vdot_marathon')]))), 'fartlek');
});

test('pace changes with no rest at all are a fartlek (FRTK·5×(2m@T+1m@M+1m@T+1m@M))', () => {
  const steps = wrap(repeat(5, [run(2, 'minutes', 'vdot_threshold'), run(1, 'minutes', 'vdot_marathon'), run(1, 'minutes', 'vdot_threshold'), run(1, 'minutes', 'vdot_marathon')]));
  assert.equal(structuralWorkoutType('fartlek', steps), 'fartlek');
  assert.equal(structuralWorkoutType('tempo', wrap(repeat(6, [run(280, 'seconds', 'vdot_threshold'), run(20, 'seconds', 'vdot_repetition')]))), 'fartlek');
});

test('segments of 3 km / 10 min or more are tempo (FRTK·2×(15m@T+3mW), INTV·3×(3K@10K+3m@E))', () => {
  assert.equal(structuralWorkoutType('fartlek', wrap(repeat(2, [run(15, 'minutes', 'vdot_threshold'), rec(3, 'minutes', 'walk')]))), 'tempo');
  assert.equal(structuralWorkoutType('intervals', wrap(repeat(3, [run(3, 'km', 'vdot_10k'), rec(3, 'minutes', 'easy')]))), 'tempo');
  // A tempo that ends with a few short reps is still a tempo: the main block is the long one.
  assert.equal(structuralWorkoutType('tempo', wrap(run(20, 'minutes', 'vdot_threshold'), rec(3, 'minutes', 'easy'), repeat(4, [run(200, 'meters', 'vdot_repetition'), rec(200, 'meters', 'easy')]))), 'tempo');
});

test('a chain of segments, each faster, is a progression (TMPO·8K@M›4K@HM); with rest between it is a tempo', () => {
  assert.equal(structuralWorkoutType('tempo', wrap(run(8, 'km', 'vdot_marathon'), run(4, 'km', 'vdot_half'))), 'progression');
  assert.equal(structuralWorkoutType('progression', wrap(run(4, 'km', 'vdot_marathon'), rec(2, 'minutes'), run(4, 'km', 'vdot_threshold'), rec(2, 'minutes'), run(4, 'km', 'vdot_threshold'))), 'tempo');
  // A progression inside each set stays one: PROG·2×(2K@M+2K@HM+2K@T+3m).
  assert.equal(structuralWorkoutType('progression', wrap(repeat(2, [run(2, 'km', 'vdot_marathon'), run(2, 'km', 'vdot_half'), run(2, 'km', 'vdot_threshold'), rec(3, 'minutes')]))), 'progression');
});

test('short reps at repetition pace are repetitions; at interval pace they are intervals (REPS·8×(400@I+200@E))', () => {
  assert.equal(structuralWorkoutType('intervals', wrap(repeat(8, [run(400, 'meters', 'vdot_repetition'), rec(400, 'meters', 'easy')]))), 'repetitions');
  assert.equal(structuralWorkoutType('repetitions', wrap(repeat(8, [run(400, 'meters', 'vdot_interval'), rec(200, 'meters', 'easy')]))), 'intervals');
});

test('named sessions and the other types keep their type', () => {
  const alternating = wrap(repeat(4, [run(1, 'km', 'vdot_threshold'), run(1, 'km', 'vdot_marathon')]));
  assert.equal(structuralWorkoutType('intervals', alternating, 'INTV·MICHIGAN'), 'intervals');
  assert.equal(structuralWorkoutType('long', alternating), 'long');
  assert.equal(structuralWorkoutType('hills', alternating), 'hills');
  assert.equal(structuralWorkoutType('fartlek', []), 'fartlek');
});

test('strides with reps of 200 m or more are repetitions (STRD·8×(200@R+1m) -> REPS); up to 100 m stay strides', () => {
  const easy = leaf('run', 'time', 10, 'minutes', 'vdot_easy');
  assert.equal(structuralWorkoutType('strides', [easy, repeat(8, [run(200, 'meters', 'vdot_repetition'), rec(1, 'minutes')])]), 'repetitions');
  assert.equal(structuralWorkoutType('strides', [easy, repeat(6, [run(100, 'meters', 'vdot_repetition'), rec(1, 'minutes')])]), 'strides');
  assert.equal(structuralWorkoutType('strides', [easy, repeat(4, [run(150, 'meters', 'vdot_repetition'), rec(1, 'minutes')])]), 'strides');
  // A long run with a 200 m in its warm-up is not touched; only strides move.
  assert.equal(structuralWorkoutType('long', wrap(repeat(8, [run(200, 'meters', 'vdot_repetition'), rec(1, 'minutes')]))), 'long');
  const saved = withStructuralType({ workoutType: 'strides', code: 'STRD·8×(200@R+1m)', name: 'STRD·8×(200@R+1m)',
    steps: [easy, repeat(8, [run(200, 'meters', 'vdot_repetition'), rec(1, 'minutes')])] });
  assert.equal(saved.workoutType, 'repetitions');
  assert.ok(saved.code?.startsWith('REPS·'), saved.code ?? '');
  assert.equal(saved.name, saved.code);
});

test('a fartlek shape floats at a medium effort, so every on/off and ladder shape reads as a fartlek', () => {
  const wrong: string[] = [];
  CATALOG_FORMS.filter((form) => form.type === 'fartlek' && form.group !== 'free' && !form.named).forEach((form) => {
    [catalogCell(form), ...formMatrix(form).flat()].forEach((cell) => {
      const got = structuralWorkoutType('fartlek', cell.steps, cell.code);
      if (got !== 'fartlek') wrong.push(`${form.id} ${cell.code} → ${got}`);
    });
  });
  assert.deepEqual([...new Set(wrong)], []);
});

test('the Library rail shows every saved workout and every catalog shape under the type its main block says', () => {
  const saved = [
    { templateId: 'a', name: 'FRTK·8×(3m@T/1m@E)', code: 'FRTK·8×(3m@T/1m@E)', workoutType: 'fartlek', status: 'active', steps: wrap(repeat(8, [run(3, 'minutes', 'vdot_threshold'), rec(1, 'minutes', 'easy')])) },
    { templateId: 'b', name: 'INTV·10×(45s@fast+30s@medium)', code: 'INTV·10×(45s@fast+30s@medium)', workoutType: 'intervals', status: 'active', steps: wrap(repeat(10, [run(45, 'seconds', 'fast'), rec(30, 'seconds', 'medium')])) },
  ];
  const rail = buildRail(saved as never);
  const wrong: string[] = [];
  rail.forEach((railType) => railType.groups.forEach((group) => {
    group.saved.forEach((row) => {
      if (structuralWorkoutType(railType.type, row.template.steps as WorkoutStep[], row.template.code) !== railType.type) wrong.push(`${railType.type}: ${row.code}`);
      if (STRUCTURE_TYPES.has(railType.type) && !row.code.startsWith(workoutTypePrefix(railType.type))) wrong.push(`${railType.type}: prefix ${row.code}`);
    });
    group.bases.forEach((base) => {
      if (!base.form.named && structuralWorkoutType(railType.type, base.cell.steps, base.cell.code) !== railType.type) wrong.push(`${railType.type}: ${base.form.id} ${base.cell.code}`);
      if (base.form.type !== railType.type || !base.cell.code.startsWith(workoutTypePrefix(railType.type))) wrong.push(`${railType.type}: ${base.form.id} labelled ${base.cell.code}`);
    });
  }));
  assert.deepEqual(wrong, []);
  const where = (code: string) => rail.find((railType) => railType.groups.some((group) => group.saved.some((row) => row.template.code === code)))?.type;
  assert.equal(where('FRTK·8×(3m@T/1m@E)'), 'intervals');
  assert.equal(where('INTV·10×(45s@fast+30s@medium)'), 'fartlek');
});

test('every save and the Library organizer file a workout under its main block, with the matching code', () => {
  const steps = wrap(repeat(8, [run(3, 'minutes', 'vdot_threshold'), rec(1, 'minutes', 'easy')]));
  const saved = withStructuralType({ workoutType: 'fartlek', code: 'FRTK·8×(3m@T/1m@E)', name: 'FRTK·8×(3m@T/1m@E)', steps });
  assert.equal(saved.workoutType, 'intervals');
  assert.match(saved.code ?? '', /^INTV·8×\(3m@T\+1m/);
  assert.equal(saved.name, saved.code);
  const own = withStructuralType({ workoutType: 'fartlek', code: 'FRTK·8×(3m@T/1m@E)', name: 'My session', steps });
  assert.equal(own.name, 'My session');
  const kept = { workoutType: 'intervals' as const, code: 'INTV·8×(3m@T+1m)', name: 'x', steps };
  assert.equal(withStructuralType(kept), kept);
  assert.equal(organizedType({ templateId: 't', workoutType: 'fartlek', code: 'FRTK·8×(3m@T/1m@E)', name: '', steps } as never), 'intervals');
});

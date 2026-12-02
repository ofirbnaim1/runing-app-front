import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { emailHash, isStrengthAudience } from './strengthAccess.ts';
import { EXERCISES } from '../components/strength/strength-exercises.ts';
import { STRENGTH_WORKOUTS } from '../components/strength/strength-workouts.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('only the owner athlete account sees the strength workouts for now', () => {
  assert.equal(emailHash('a'), 'e40c292c');
  assert.equal(isStrengthAudience(null), false);
  assert.equal(isStrengthAudience(''), false);
  assert.equal(isStrengthAudience('someone@example.com'), false);
  assert.equal(isStrengthAudience(` ${'OFIRBNAIM'}@gmail.com `), true);
});

test('the Home card and both screens check the audience', () => {
  assert.match(read('src/app/screens/Home.tsx'), /isStrengthAudience\(athleteEmail\) \? <StrengthHomeCard/);
  const screens = read('src/app/screens/Strength.tsx');
  assert.equal(screens.match(/if \(!isStrengthAudience\(athleteEmail\)\) return <Navigate to="\/" replace \/>;/g)?.length, 2);
});

test('the 9 workouts use every figure exercise exactly once', () => {
  const used = STRENGTH_WORKOUTS.flatMap((workout) => workout.exercises);
  assert.equal(STRENGTH_WORKOUTS.length, 9);
  assert.equal(used.length, EXERCISES.length);
  assert.deepEqual([...used].sort(), EXERCISES.map((exercise) => exercise.id).sort());
});

test('exercise names keep their original English, every other text is Hebrew without sketch notes', () => {
  for (const exercise of EXERCISES) {
    assert.match(exercise.name, /^[A-Za-z0-9'/ -]+$/, exercise.id);
    for (const field of [exercise.hint, exercise.cue, exercise.part, exercise.check, exercise.easier, exercise.harder]) {
      assert.match(field, /[֐-׿]/, `${exercise.id}: ${field}`);
      // A Latin run inside a Hebrew line is isolated (FSI…PDI), so it keeps its own direction.
      assert.doesNotMatch(field.replace(/⁨[^⁩]*⁩/g, ''), /[A-Za-z]/, `${exercise.id}: ${field}`);
      assert.doesNotMatch(field, /הדמות|בסבב הזה|תיקנתי|הוספתי|אדם אמיתי|נוחתים רך(?!ה)/, `${exercise.id}: ${field}`);
    }
  }
});

test('the 3.3 MB figure is never precached: it downloads only when an exercise opens', () => {
  assert.match(read('vite.config.ts'), /globIgnores: \[[^\]]*'strength\/\*\*'/);
});

test('the exercise sheet opens tall on the phone, so the notes show without scrolling the page', () => {
  assert.match(read('src/app/components/strength/StrengthPlayer.tsx'), /className="st-sheet"/);
  assert.match(read('src/styles/strength.css'), /\.g-sheet\.st-sheet\[data-sheet="sheet"\] \{ height: calc\(100dvh - env\(safe-area-inset-top\) - 8px\); max-height: none !important; \}/);
});

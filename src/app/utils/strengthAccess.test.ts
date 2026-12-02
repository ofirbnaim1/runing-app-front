import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { emailHash, isStrengthAudience } from './strengthAccess.ts';
import { STRENGTH_NEWS_KEY, strengthNewsText } from './strengthNews.ts';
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

// 2026-12-02: the one-time Home window that introduces the strength workouts, like the dynamic warm-up one.
test('the strength news window: counts from the library, the coach voice, one key, before the drills window on Home', () => {
  const text = strengthNewsText();
  assert.match(text, new RegExp(`${STRENGTH_WORKOUTS.length} אימוני כוח`));
  assert.match(text, new RegExp(`${EXERCISES.length} תרגילים`));
  assert.match(text, /^הוספתי /);
  assert.doesNotMatch(text, /המאמן|Garmin|\.$/);
  assert.equal(STRENGTH_NEWS_KEY, 'rc.strength.news.v1');
  const home = read('src/app/screens/Home.tsx');
  assert.match(home, /isStrengthNewsDue\(athleteEmail, clubId\) \? <StrengthNews \/> : <DynamicWarmupNews /);
  // QA logins mark it seen, like the drills window, so it does not cover the other tests.
  assert.match(read('qa/tests/auth.setup.ts'), /localStorage\.setItem\('rc\.strength\.news\.v1', '1'\)/);
});

// 2026-12-02: after signing, the library opened at the bottom of the page (where the sign button was).
test('signing the waiver brings the screen behind it to its title', () => {
  const gate = read('src/app/components/strength/StrengthWaiverGate.tsx');
  assert.match(gate, /if \(justSigned\) scrollPageTo\(0\);/);
  assert.match(gate, /setSigned\(true\); setJustSigned\(true\);/);
});

test('the Home card and both screens check the audience', () => {
  assert.match(read('src/app/screens/Home.tsx'), /isStrengthAudience\(athleteEmail\) \? <StrengthHomeCard/);
  const screens = read('src/app/screens/Strength.tsx');
  assert.equal(screens.match(/if \(!isStrengthAudience\(athleteEmail\)\) return <Navigate to="\/" replace \/>;/g)?.length, 2);
});

// 2026-12-02: the owner's wording for the library intro (programs, counted from the library).
test('the library intro says how many programs, in the coach voice', () => {
  assert.match(read('src/app/screens/Strength.tsx'), /בניתי לכם \{STRENGTH_WORKOUTS\.length\} תוכניות אימוני כוח לרצים, בשלוש רמות\. בוחרים/);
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

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { isStrengthAudience } from './strengthAccess.ts';
import { STRENGTH_NEWS_KEY, skipNewsWindowsForNewAthlete, strengthNewsText } from './strengthNews.ts';
import { NEWS_KEY as DYNAMIC_WARMUP_NEWS_KEY } from './dynamicWarmupNews.ts';
import { EXERCISES, GROUPS } from '../components/strength/strength-exercises.ts';
import { STRENGTH_WORKOUTS } from '../components/strength/strength-workouts.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

// 2026-12-03: opened to every athlete; the waiver still comes first on every strength screen.
test('every signed-in athlete sees the strength workouts, behind the waiver', () => {
  assert.equal(isStrengthAudience(null), false);
  assert.equal(isStrengthAudience(''), false);
  assert.equal(isStrengthAudience('  '), false);
  assert.equal(isStrengthAudience('someone@example.com'), true);
  const screens = read('src/app/screens/Strength.tsx');
  assert.equal(screens.match(/<StrengthWaiverGate>/g)?.length, 2);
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
  assert.match(home, /isStrengthNewsDue\(athleteEmail, clubId\)\s+\? <StrengthNews \/>[\s\S]*<DynamicWarmupNews /);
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

// 2026-12-02: a new athlete gets no "what's new" windows, and the drills chapter has no "new" tag any more.
test('finishing the first-run screens marks both news windows seen; the drills chapter has no new tag', () => {
  const store = new Map<string, string>();
  const globals = globalThis as unknown as { window?: unknown };
  const before = globals.window;
  globals.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } };
  try {
    skipNewsWindowsForNewAthlete();
    assert.equal(store.get('rc.strength.news.v1'), '1');
    assert.equal(store.get(DYNAMIC_WARMUP_NEWS_KEY), '1');
  } finally {
    globals.window = before;
  }
  assert.match(read('src/app/screens/Onboarding.tsx'), /await completeOnboarding\(onboardingRequest\);\s+skipNewsWindowsForNewAthlete\(\);/);
  const chapter = read('src/app/components/planning/DynamicWarmup.tsx');
  assert.doesNotMatch(chapter, /dw-new"|showNew|New drills tag/);
});

// 2026-12-02: the owner's wording for the library intro (counted from the library; "תוכניות" did not fit).
test('the library intro says how many workouts, in the coach voice', () => {
  const screen = read('src/app/screens/Strength.tsx');
  assert.match(screen, /בניתי לכם \{STRENGTH_WORKOUTS\.length\} אימוני כוח לרצים, בשלוש רמות\. בוחרים אימון ועושים אותו מתי שנוח לכם\. הסטים והחזרות הם הצעה שלי, ואת המשקל והקצב קובעים אתם</);
  assert.doesNotMatch(screen, /תוכניות/);
});

// 2026-12-02: the owner approved names that say what each workout builds, not the gear ("רגל אחת וקופסה").
test('the Home card counts workouts and exercises, without "with a figure"', () => {
  const card = read('src/app/components/home/StrengthHomeCard.tsx');
  assert.match(card, /\{STRENGTH_WORKOUTS\.length\} אימונים לרצים · \{TOTAL_EXERCISES\} תרגילים</);
  assert.doesNotMatch(card, /עם דמות/);
});

test('the workout names the owner approved', () => {
  assert.deepEqual(STRENGTH_WORKOUTS.map((workout) => workout.name), [
    'יציבות ברך וקרסול', 'ישבן ויציבות אגן', 'כוח רגליים בסיסי',
    'סקוואט וכוח רגליים', 'ירך אחורית וישבן', 'כוח על רגל אחת',
    'פליומטרי · קרסול ושוק', 'פליומטרי · גובה ומרחק', 'פליומטרי · בלימה',
  ]);
  // No "קפיצות קופסה", and no line under a name that repeats the name.
  assert.equal(GROUPS.box, 'נחיתה ובלימה');
  assert.ok(!Object.values(GROUPS).includes('קפיצות קופסה'));
  for (const workout of STRENGTH_WORKOUTS) assert.ok(!workout.why.startsWith(workout.name), workout.id);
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

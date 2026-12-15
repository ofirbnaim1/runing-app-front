import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import test from 'node:test';
import { dictionaryParts, heDictionary } from './he/index.ts';
import type { DictionaryValue } from './i18n.ts';

// Wording guard (approved redesign, "one language"). The wording dictionary lives in docs/ui-conventions.md
// section 1: one name per concept across the whole app. This test fails the build when an OLD variant comes
// back, in the Hebrew dictionaries or in the component sources.
//
// To add a new rule, add a row to WORDING_RULES. A legitimate non-UI use goes in ALLOW with a reason.

type Rule = {
  id: string;
  /** What the old wording was and what replaces it. */
  message: string;
  /** Matched against Hebrew dictionary VALUES (and each plural form). */
  value?: RegExp;
  /** Text removed from a value before matching: {placeholders} and quoted external names. */
  ignore?: RegExp;
  /** Matched against component/screen source text (non-test files). */
  source?: RegExp;
};

const WORDING_RULES: readonly Rule[] = [
  { id: 'unplanned-free-run', message: 'an unscheduled run is "לא מתוכנן", never "ריצה חופשית"', value: /ריצה חופשית/ },
  { id: 'unplanned-garmin-tag', message: 'no "ריצת Garmin" tag: an unscheduled run has one tag, "לא מתוכנן"', value: /ריצת\s*(?:Garmin|גרמין)/ },
  { id: 'status-done', message: 'a done workout is "בוצע", not "הושלם"', value: /הושל[םמ]/ },
  { id: 'status-missed', message: 'a workout that did not happen is "לא בוצע", not "הוחמץ"', value: /הוחמ[צץ]/ },
  { id: 'english-workouts', message: 'counts are Hebrew ("3 אימונים"), never "3 workouts"', value: /\bworkouts?\b/i, ignore: /\{\w+\}|Workout import/g },
  { id: 'recorded-laps', message: 'the activity block title is "פרטי הפעילות", not "הקפות מוקלטות"', value: /הקפות מוקלטות|הקפה מוקלטת/ },
  { id: 'calendar-variants', message: 'the calendar is "לוח": not "לוח אימונים" / "לוח שנה" / "השבוע שלי"', value: /לוח\s+(?:ה)?(?:אימונים|שנה)|השבוע שלי/ },
  { id: 'mark-paid', message: 'action labels are nouns: "סימון כשולם", not "סמן כשולם"', value: /סמן כשולם/ },
  { id: 'add-coach', message: 'creating a coach is "הוספת מאמן/ת"', value: /הוספת מאמן(?!\/ת)/ },
  { id: 'your-average', message: 'the "Your average..." line between the Home cards was removed', value: /Your average/i, source: /Your average/ },
  { id: 'product-name', message: 'the product name "RunCompare" is never shown (use APP_NAME / the club name)', value: /RunCompare/i, source: /RunCompare/ },
  { id: 'free-run-keys', message: 'the "Free run" / "Garmin run" tags are retired', source: /\bt\(\s*['"](?:Free run|Garmin run)['"]/ },
  { id: 'schedule-as-title', message: 'the coach calendar is "לוח", not "תזמון": navigation labels use GLOSSARY.calendar', source: /GLOSSARY\.(?:schedule|scheduledWorkouts)\b/ },
];

// Legitimate uses of an old word that is NOT a UI wording violation. `key` is the English dictionary key.
const ALLOW: ReadonlyArray<{ rule: string; key: string; reason: string }> = [
  { rule: 'status-done', key: 'Sync complete', reason: 'a sync finishing is not a workout status ("הסנכרון הושלם")' },
  { rule: 'status-done', key: "Garmin didn't finish connecting", reason: 'a connection attempt, not a workout' },
  { rule: 'status-done', key: 'The Garmin sign-in was not finished, so nothing was linked.', reason: 'a sign-in attempt, not a workout' },
  { rule: 'status-done', key: 'Ask us to delete your account and all your data. Email us and we will confirm once it is done.', reason: 'an account deletion request being finished, not a workout' },
];

const FILE_SKIP = new Set([join('src', 'app', 'i18n', 'wording-guard.test.ts')]);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      sourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) && !FILE_SKIP.has(full)) {
      out.push(full);
    }
  }
  return out;
}

function forms(value: DictionaryValue): string[] {
  if (typeof value === 'string') return [value];
  if ('male' in value) return [value.male, value.female, value.other];
  return [value.one, value.two ?? '', value.other].filter(Boolean);
}

// Every entry of every dictionary FILE: the merged dictionary keeps only the last copy of a repeated key.
const allEntries = Object.entries(dictionaryParts).flatMap(([part, dictionary]) => Object.entries(dictionary).map(([key, value]) => ({ part, key, value })));

const allowedFor = (rule: string, key: string) => ALLOW.some((entry) => entry.rule === rule && entry.key === key);

test('no old wording variant in the Hebrew dictionaries', () => {
  const found: string[] = [];
  for (const rule of WORDING_RULES) {
    if (!rule.value) continue;
    for (const { part, key, value } of allEntries) {
      if (allowedFor(rule.id, key)) continue;
      if (forms(value).some((form) => rule.value!.test(rule.ignore ? form.replace(rule.ignore, '') : form))) found.push(`[${rule.id}] ${rule.message}: ${part}.ts / ${key}`);
    }
  }
  assert.deepEqual(found, []);
});

test('no old wording variant in component and screen sources', () => {
  const found: string[] = [];
  for (const file of sourceFiles('src')) {
    // The Hebrew dictionaries are covered by the value check above (a key may legitimately be English).
    if (file.includes(`${sep}i18n${sep}he${sep}`)) continue;
    const text = readFileSync(file, 'utf8');
    for (const rule of WORDING_RULES) {
      if (rule.source?.test(text)) found.push(`[${rule.id}] ${rule.message}: ${file}`);
    }
  }
  assert.deepEqual(found, []);
});

test('every allow-list row still points at a real dictionary key (no stale exceptions)', () => {
  const stale = ALLOW.filter((entry) => !(entry.key in heDictionary)).map((entry) => entry.key);
  assert.deepEqual(stale, []);
  for (const entry of ALLOW) assert.ok(entry.reason.length > 10, entry.key);
});

test('the dictionary has no retired keys and no action label in the imperative', () => {
  const retiredKeys = ['Free run', 'Garmin run', 'Training Calendar', 'Scheduled workouts'];
  assert.deepEqual(allEntries.filter((entry) => retiredKeys.includes(entry.key)).map((entry) => `${entry.part}.ts / ${entry.key}`), []);
  // Buttons are nouns ("סימון כשולם", "מחיקה"), not commands to a masculine reader.
  const IMPERATIVE_FIRST_WORDS = new Set(['סמן', 'מחק', 'שמור', 'הוסף', 'ערוך', 'שלח', 'בטל', 'העתק', 'שכפל', 'הסר', 'פתח', 'צור', 'נקה', 'אשר', 'נתק', 'עדכן', 'הצג', 'סגור', 'העלה', 'שתף', 'אפס']);
  const found = allEntries
    .filter(({ value }) => forms(value).some((form) => IMPERATIVE_FIRST_WORDS.has(form.split(/\s+/)[0] ?? '')))
    .map(({ part, key }) => `${part}.ts / ${key}`);
  assert.deepEqual(found, []);
});

test('the Hebrew count of workouts follows the Hebrew plural rules', () => {
  const entry = heDictionary['{count} workouts'];
  assert.ok(entry && typeof entry === 'object' && 'one' in entry);
  assert.equal(entry.one, 'אימון אחד');
  assert.equal(entry.two, 'שני אימונים');
  assert.equal(entry.other, '{count} אימונים');
});

// No visible English: aria-label, placeholder, title and alt are read aloud or shown, so they go through t().
// A literal attribute starting with a Latin letter is a violation unless it is on this list.
const ATTRIBUTE_ALLOW: ReadonlyArray<{ file: string; reason: string }> = [
  { file: join('src', 'app', 'screens', 'DevTools.tsx'), reason: 'developer-only page, routed to / in production builds' },
];

test('no hard-coded English in aria-label, placeholder, title or alt', () => {
  const found: string[] = [];
  for (const file of sourceFiles('src')) {
    if (ATTRIBUTE_ALLOW.some((entry) => entry.file === file) || !file.endsWith('.tsx')) continue;
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\b(aria-label|placeholder|title|alt)="([A-Za-z][^"{]*)"/g)) {
      // An example e-mail address in an input is a format hint, not a word.
      if (match[2].includes('@')) continue;
      found.push(`${file}: ${match[1]}="${match[2]}"`);
    }
  }
  assert.deepEqual(found, []);
});

test('date fields get a translated label (every literal label has a Hebrew entry)', () => {
  const missing: string[] = [];
  for (const file of sourceFiles('src')) {
    if (!file.endsWith('.tsx')) continue;
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/<DateInputField[^>]*\blabel="([^"]+)"/g)) {
      if (!(match[1] in heDictionary)) missing.push(`${file}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

// Hebrew values contain no English words except brand names, units, standard abbreviations and quoted
// names from other products' screens. Anything else is an untranslated leak.
const ALLOWED_LATIN = new Set([
  // The season sheet's opening-level modifier "BMI 30+", as coaches write it.
  'BMI',
  'Garmin', 'VDOT', 'VO2max', 'LTHR', 'TRIMP', 'bpm', 'km', 'min', 'kcal', 'RPE', 'HR', 'JPEG', 'PNG', 'WEBP', 'WebP', 'MB',
  'mm', 'ss', 'h', 'm', 's', 'K', 'HH', 'MM', 'SS', 'RunningApp', 'Ofir', 'Running', 'Club', 'ID', 'PDF', 'CSV', 'GDPR', 'AWS', 'Cloudflare', 'OpenFreeMap', 'IP', 'GPS', 'Safari', 'coachofir', 'com', 'Chrome', 'Android', 'iPhone', 'EU', 'UK', 'Ctrl', 'Z', 'A', 'B', 'C',
  // Keyboard keys are printed on the keys in English.
  'Enter', 'Shift',
  // Workout notation shown in the Library guide (units and intensity letters are written the same in every language).
  'KM', 'N', 'E', 'M', 'HM', 'T', 'I', 'R', 'LONG',
  // The user's term for short fast repeats (≤100 m), kept in English across the app.
  'Strides', 'strides',
  // The type of short fast repeats at 1500/3K pace, named in English like Strides.
  'Repetitions',
  // The running drills A-Skip and B-Skip have no Hebrew name.
  'Skip',
]);
// Quoted names from Garmin's own English screens, and the hosting region in the privacy policy.
// "Garmin Connect" is the name of Garmin's phone app.
// "Request Data Export" is the button on Garmin's site that the athlete has to find.
const QUOTED_EXTERNAL_NAMES = /Workout import|Daily health stats|Amazon Web Services|Garmin Connect|Request Data Export|DOWNLOAD|eu-central-\d/g;

test('Hebrew dictionary values hold no untranslated English words', () => {
  const found: string[] = [];
  for (const { part, key, value } of allEntries) {
    for (const form of forms(value)) {
      const text = form.replace(/\{\w+\}/g, '').replace(QUOTED_EXTERNAL_NAMES, '');
      const words = (text.match(/[A-Za-z][A-Za-z0-9]*/g) ?? []).filter((word) => !ALLOWED_LATIN.has(word));
      if (words.length > 0) found.push(`${part}.ts / ${key} => ${words.join(', ')}`);
    }
  }
  assert.deepEqual(found, []);
});

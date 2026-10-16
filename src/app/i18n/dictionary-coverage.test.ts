import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { dictionaryParts, heDictionary } from './he/index.ts';

// Completeness guard: every English literal passed to t()/tk()/tn() in src must have a
// Hebrew entry. For tn(count, one, other) the dictionary key is `other`.
function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === 'i18n') continue;
      sourceFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

// A single-, double- or back-quoted literal without ${} interpolation (3 capture groups).
const STRING = String.raw`(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|` + '`' + String.raw`([^` + '`' + String.raw`$\\\n]*)` + '`)';
const unescape = (s: string) => s.replace(/\\(['"`\\])/g, '$1').replace(/\\n/g, '\n');

test('every t()/tk()/tn() literal in src has a Hebrew translation', () => {
  const simple = new RegExp(String.raw`(?<![\w.])(?:t|tk)\(\s*` + STRING, 'g');
  const plural = new RegExp(String.raw`(?<![\w.])tn\(\s*[^,]+,\s*` + STRING + String.raw`\s*,\s*` + STRING, 'g');
  const missing: string[] = [];
  for (const file of sourceFiles('src')) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(simple)) {
      const key = unescape(m[1] ?? m[2] ?? m[3] ?? '');
      if (key && !(key in heDictionary)) missing.push(`${file}: ${key}`);
    }
    for (const m of text.matchAll(plural)) {
      const key = unescape(m[4] ?? m[5] ?? m[6] ?? '');
      if (key && !(key in heDictionary)) missing.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('Hebrew entries keep the placeholders of their English key', () => {
  const bad: string[] = [];
  const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
  for (const [key, value] of Object.entries(heDictionary)) {
    const form = typeof value === 'string' ? value : value.other;
    if (names(form) !== names(key)) bad.push(key);
  }
  assert.deepEqual(bad, []);
});

test('a key defined in several dictionary files has one translation', () => {
  const seen = new Map<string, string>();
  const conflicts: string[] = [];
  for (const [part, dictionary] of Object.entries(dictionaryParts)) {
    for (const [key, value] of Object.entries(dictionary)) {
      const flat = JSON.stringify(value);
      const previous = seen.get(key);
      if (previous !== undefined && previous !== flat) conflicts.push(`${part}: ${key}`);
      seen.set(key, flat);
    }
  }
  assert.deepEqual(conflicts, []);
});

test('keys are never lowercased or built from template strings before t()', () => {
  const bad: string[] = [];
  for (const file of sourceFiles('src')) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/(?<![\w.$])t\(\s*(?:[\w.]+\.toLowerCase\(\)|`[^`]*\$\{)/g)) bad.push(`${file}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});

test('score helpers build no English sentences by hand', () => {
  const text = readFileSync('src/app/utils/planScores.ts', 'utf8');
  const literals = [...text.matchAll(/`([^`]*)`/g)].map((m) => m[1]);
  const english = literals.filter((l) => /(of|done|due|on target|percent|workouts?)/i.test(l.replace(/\$\{[^}]*\}/g, '')));
  assert.deepEqual(english, []);
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve(process.cwd(), 'src/app/screens/WeeklyComparison.tsx'), 'utf8');
const toneFunction = source.slice(source.indexOf('function getChangeTone'), source.indexOf('function ChangeCell'));

test('a week-over-week volume decrease is shown in a neutral color, not red', () => {
  assert.match(toneFunction, /case 'down':\s*case 'flat':\s*return 'text-zinc-300';/);
  assert.doesNotMatch(toneFunction, /text-red-\d+/);
});

test('change labels carry a sign so direction does not depend on color', () => {
  assert.match(source, /label: `\$\{raw > 0 \? '\+' : '−'\}\$\{Math\.abs\(raw\)\.toFixed\(1\)\}%`/);
  assert.match(source, /<ArrowDown aria-hidden="true"/);
  assert.match(source, /<ArrowUp aria-hidden="true"/);
});

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// Every dropdown is AppSelect (docs/ui-conventions.md 5.2): no native select anywhere.

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx$/.test(name)) out.push(full.replace(/\\/g, '/'));
  }
  return out;
}

test('no native select element anywhere in src', () => {
  const found: string[] = [];
  for (const file of sourceFiles('src')) {
    if (/<select/.test(readFileSync(file, 'utf8'))) found.push(file);
  }
  assert.deepEqual(found, []);
});

test('the old shadcn select primitive is gone and nothing imports it', () => {
  for (const file of sourceFiles('src')) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /ui\/select['"]/, file);
  }
});

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// Every dropdown is AppSelect (docs/ui-conventions.md 5.2). These files still hold a native select
// because another session owns them; they migrate when that work lands, and then leave this list.
const DEFERRED = new Map<string, number>([
  ['src/app/components/calendar-events/CalendarEventDialog.tsx', 2],
  ['src/app/screens/PlanningAthletes.tsx', 2],
  ['src/app/components/planning/WorkoutBuilderDialog.tsx', 2],
]);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx$/.test(name)) out.push(full.replace(/\\/g, '/'));
  }
  return out;
}

test('no new native select element outside the deferred allowlist', () => {
  const found = new Map<string, number>();
  for (const file of sourceFiles('src')) {
    const count = (readFileSync(file, 'utf8').match(/<select\b/g) || []).length;
    if (count > 0) found.set(file, count);
  }
  assert.deepEqual(Object.fromEntries([...found].sort()), Object.fromEntries([...DEFERRED].sort()));
});

test('the old shadcn select primitive is gone and nothing imports it', () => {
  for (const file of sourceFiles('src')) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /ui\/select['"]/, file);
  }
});

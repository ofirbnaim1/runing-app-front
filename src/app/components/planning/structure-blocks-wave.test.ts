import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('no planned-workout screen draws the old flat profile bar', () => {
  for (const file of ['src/app/components/planning/LegacyPlannedSection.tsx', 'src/app/screens/ScheduledWorkoutDetails.tsx']) {
    assert.doesNotMatch(read(file), /<\w*StructureBar\b[^>]*\sprofile[\s/>]/, file);
  }
});

test('the executed columns keep the Home proportions on a chart without a pace axis', () => {
  const columns = read('src/app/components/workouts/review/execution-columns.ts');
  assert.match(columns, /block\.kind === 'recovery' \? 0\.18 : block\.kind === 'work' && !block\.oneSided \? 1 : 0\.4/);
});

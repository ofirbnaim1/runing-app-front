import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('planned step blocks use the Home wave colours and heights and rise in a wave', () => {
  const bar = read('src/app/components/planning/WorkoutStructureBar.tsx');
  assert.match(bar, /className="g-step-fill" data-intensity=\{segment\.intensity\}/);
  assert.match(bar, /blockRiseDelay\(index, blockCount\)/);
  assert.doesNotMatch(bar, /SEGMENT_BACKGROUND|PROFILE_HEIGHT|profile\?/, 'one look everywhere, no flat mode');

  const css = read('src/styles/glass.css');
  assert.match(css, /\.g-step-fill\[data-intensity='hard'\] \{ height: 100%; background: linear-gradient\(180deg, #ffe4b3 0%, #f5c76b 100%\)/);
  assert.match(css, /\.g-step-fill\[data-intensity='easy'\] \{ height: 40%;/);
  assert.match(css, /\.g-step-fill\[data-intensity='recovery'\] \{ height: 18%;/);
  assert.match(css, /\.g-wave > span \{ animation: none; \}\s*\.g-step-fill \{ animation: none; \}/, 'no rise under reduced motion');

  for (const file of ['src/app/components/planning/LegacyPlannedSection.tsx', 'src/app/screens/ScheduledWorkoutDetails.tsx']) {
    assert.doesNotMatch(read(file), /<\w*StructureBar\b[^>]*\sprofile[\s/>]/, file);
  }
});

test('the executed columns keep the Home proportions on a chart without a pace axis', () => {
  const columns = read('src/app/components/workouts/review/execution-columns.ts');
  assert.match(columns, /block\.kind === 'recovery' \? 0\.18 : block\.kind === 'work' && !block\.oneSided \? 1 : 0\.4/);
});

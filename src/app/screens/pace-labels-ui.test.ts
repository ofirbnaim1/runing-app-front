import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import test from 'node:test';

const root = process.cwd();
const read = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? sourceFiles(full) : /\.tsx?$/.test(name) && !/\.test\.ts$/.test(name) ? [full] : [];
  });
}

// Screens that show a recorded run's pace (summary `avgPace` or `actualRunAvgPaceSecondsPerKm`).
const RUN_PACE_SCREENS = [
  'src/app/components/home/RecentRunsCard.tsx',
  'src/app/screens/Workouts.tsx',
  'src/app/screens/WorkoutDetails.tsx',
  'src/app/components/workouts/WorkoutOverviewList.tsx',
];

test('no screen uses the old "Run Avg Pace" name', () => {
  const offenders = sourceFiles(resolve(root, 'src/app'))
    .filter((file) => /Run Avg Pace|Run avg pace/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(root, file).replace(/\\/g, '/'));
  assert.deepEqual(offenders, []);
});

test("screens that show a run's pace use the shared labels, not literals", () => {
  for (const file of RUN_PACE_SCREENS) {
    const source = read(file);
    assert.doesNotMatch(source, />Avg Pace<|>Run pace<|label="Avg pace"|label="Run pace"/, file);
    assert.match(source, /from '(?:\.\.\/)+utils\/paceMetrics'/, file);
  }
});

test('Home and the Workouts list show the same pace field: the whole-run Avg pace', () => {
  const home = read('src/app/components/home/RecentRunsCard.tsx');
  const workouts = read('src/app/screens/Workouts.tsx');
  assert.match(home, /formatAvgPace\(run\.avgPace\)/);
  assert.match(workouts, /const pace = showMetrics \? formatAvgPace\(workout\.avgPace\) : ''/);
  assert.doesNotMatch(workouts, /label=\{RUN_PACE_LABEL\} value=\{pace\}/);
});

test('Details shows the whole-run pace as Avg pace', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');
  // The run summary card at the top shows it (2026-12-11): Garmin's avgPace, under the shared label.
  assert.match(details, /avgPace=\{formatAvgPace\(workout\.avgPace\)\}/);
  assert.match(read('src/app/components/share/RunSummaryCard.tsx'), /label: t\(AVG_PACE_LABEL\)/);
});

test('the shared pace module defines one label per field', () => {
  const module = read('src/app/utils/paceMetrics.ts');
  assert.match(module, /export const AVG_PACE_LABEL = tk\('Avg pace'\);/);
  assert.match(module, /export const RUN_PACE_LABEL = tk\('Run pace'\);/);
});

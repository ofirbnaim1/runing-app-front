import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import test from 'node:test';

const root = process.cwd();
const read = (relativePath: string) => readFileSync(resolve(root, relativePath), 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? sourceFiles(full) : /\.(tsx?|jsx?)$/.test(name) ? [full] : [];
  });
}

test('no source file injects raw HTML', () => {
  assert.equal(existsSync(resolve(root, 'src/app/components/InsightCard.tsx')), false);
  const users = sourceFiles(resolve(root, 'src'))
    .filter((file) => !/\.test\.ts$/.test(file) && /dangerouslySetInnerHTML/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(root, file).replace(/\\/g, '/'));
  assert.deepEqual(users, []);
});

test('the Garmin connect screen does not log to the console', () => {
  const screen = read('src/app/screens/ConnectGarmin.tsx');
  assert.doesNotMatch(screen, /garmin-connect-debug/);
  assert.doesNotMatch(screen, /console\.(info|log|debug|error)\(/);
});

test('.env is ignored and .env.example documents the key without a value', () => {
  assert.match(read('.gitignore'), /^\.env\r?$/m);
  const example = read('.env.example');
  assert.match(example, /^VITE_API_URL=https:\/\/<api-id>\.execute-api\.<region>\.amazonaws\.com\/Prod\r?$/m);
});

test('Garmin success waits for the session before deciding the user is signed out', () => {
  const screen = read('src/app/screens/GarminSuccess.tsx');
  const waits = screen.indexOf('if (sessionLoading) {');
  const redirect = screen.indexOf("navigate('/login', { replace: true });");
  assert.ok(waits > 0 && redirect > waits, 'the session check comes before the /login redirect');
  assert.match(screen, /\}, \[athleteEmail, navigate, sessionLoading, updateGarminStatus\]\);/);
});

test('orphan legacy components stay deleted', () => {
  for (const file of [
    'src/app/components/DateRangeSelector.tsx',
    'src/app/components/PeriodSelector.tsx',
    'src/app/components/EmptyState.tsx',
    'src/app/components/ui/chart.tsx',
    'src/app/components/ui/sidebar.tsx',
    'src/app/components/ui/password-input.tsx',
    // The one assign flow replaced the schedule dialog (2026-10-31).
    'src/app/components/planning/ScheduleWorkoutDialog.tsx',
    'src/app/components/planning/schedule-dialog-state.ts',
    'src/app/components/planning/AthleteEstimateBreakdown.tsx',
  ]) {
    assert.equal(existsSync(resolve(root, file)), false, `${file} has no importer and should not come back`);
  }
});

test('converted screens and components use Glass tokens, not the legacy zinc / shadcn styling', () => {
  for (const file of [
    'src/app/components/DateRangeFields.tsx',
    'src/app/components/InstallAppPrompt.tsx',
    'src/app/components/LoadingState.tsx',
    'src/app/components/MemberPasswordReset.tsx',
    'src/app/components/MetricCard.tsx',
    'src/app/components/PageBackNavigation.tsx',
    'src/app/components/planning/AssignedWorkoutPresentation.tsx',
    'src/app/components/planning/RunAveragePace.tsx',
    'src/app/components/table/sorting.tsx',
    'src/app/components/TemporaryPasswordDialog.tsx',
    'src/app/components/workouts/WorkoutOverviewList.tsx',
    'src/app/components/WorkoutSelector.tsx',
    'src/app/screens/Progress.tsx',
    'src/app/components/progress/ProgressCharts.tsx',
    'src/app/components/progress/ProgressCardParts.tsx',
    'src/app/components/progress/PeriodHeroCard.tsx',
    'src/app/components/progress/CumulativeCard.tsx',
    'src/app/components/progress/VolumeCard.tsx',
    'src/app/components/progress/PaceTrendCard.tsx',
    'src/app/components/progress/IntensityCard.tsx',
    'src/app/components/progress/FormCard.tsx',
    'src/app/components/progress/CompareCard.tsx',
    'src/app/screens/WorkoutComparison.tsx',
    'src/app/screens/WorkoutComparisonTablePoc.tsx',
    'src/app/screens/DevTools.tsx',
  ]) {
    const source = read(file);
    assert.doesNotMatch(source, /zinc-\d/, `${file} has no zinc classes`);
    assert.doesNotMatch(source, /from '[^']*ui\/(card|button|input|select)'/, `${file} uses Glass, not shadcn card/button/input/select`);
    assert.doesNotMatch(source, /text-emerald-\d|bg-emerald-\d|text-sky-\d|text-purple-\d/, `${file} takes status colours from utils/statusTone`);
  }
});

test('no zinc classes remain anywhere in the app source', () => {
  for (const file of [
    'src/app/components/profile/AthleteProfileEditorSections.tsx',
    'src/app/screens/PlanningAthletes.tsx',
    'src/app/screens/PlanningAthleteView.tsx',
  ]) {
    assert.doesNotMatch(read(file), /zinc-\d/, `${file} has no zinc classes`);
  }
});

test('charts label axes with units and share the scale helper', () => {
  const compare = read('src/app/components/compare/CompareLineChart.tsx');
  assert.match(compare, /min\/km/);
  assert.match(compare, /bpm/);
  for (const file of ['src/app/components/compare/CompareLineChart.tsx']) {
    assert.match(read(file), /utils\/chartScale/, `${file} uses chartScale`);
  }
  // Progress km charts share one "nice" km axis (0, half, top).
  for (const file of ['src/app/components/progress/VolumeCard.tsx', 'src/app/components/progress/CumulativeCard.tsx']) {
    assert.match(read(file), /const axis = kmAxis\(top\);/, `${file} uses kmAxis`);
  }
  assert.match(read('src/app/components/home/WeeklyMileageChart.tsx'), /Distance per day, km/);
});

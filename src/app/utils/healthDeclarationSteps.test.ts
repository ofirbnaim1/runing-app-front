import assert from 'node:assert/strict';
import test from 'node:test';
import { declarationSteps, firstStepWithProblem, problemsForStep, problemStep, progressPosition, progressSteps } from './healthDeclarationSteps.ts';
import { stepProgressPercent, resolveStepState } from '../components/auth/auth-steps.ts';

test('the questionnaire step exists only when there are questions; the certificate step only after a "yes"', () => {
  assert.deepEqual(declarationSteps({ questions: [{}] }), ['questions', 'declaration', 'sign']);
  assert.deepEqual(declarationSteps({ questions: [{}] }, true), ['questions', 'certificate', 'declaration', 'sign']);
  assert.deepEqual(declarationSteps({ questions: [] }), ['declaration', 'sign']);
  assert.deepEqual(declarationSteps({ questions: [] }, true), ['declaration', 'sign']);
});

test('the progress indicator has three steps; the certificate belongs to step 1', () => {
  const text = { questions: [{}] };
  assert.deepEqual(progressSteps(text), ['questions', 'declaration', 'sign']);
  assert.equal(progressPosition('questions', text), 1);
  assert.equal(progressPosition('certificate', text), 1);
  assert.equal(progressPosition('declaration', text), 2);
  assert.equal(progressPosition('sign', text), 3);
  assert.equal(progressPosition('sign', { questions: [] }), 2);
});

test('each problem belongs to the step where it is fixed', () => {
  assert.equal(problemStep('answers'), 'questions');
  assert.equal(problemStep('certificate'), 'certificate');
  assert.equal(problemStep('certificateDate'), 'certificate');
  assert.equal(problemStep('consent'), 'declaration');
  for (const problem of ['name', 'nationalId', 'signature', 'guardian'] as const) assert.equal(problemStep(problem), 'sign');
  assert.deepEqual(problemsForStep('sign', ['answers', 'name', 'consent', 'nationalId']), ['name', 'nationalId']);
  assert.deepEqual(problemsForStep('declaration', ['answers', 'name', 'consent']), ['consent']);
  assert.deepEqual(problemsForStep('questions', ['name']), []);
});

test('submitting jumps to the earliest step with a problem', () => {
  const steps = declarationSteps({ questions: [{}] }, true);
  assert.equal(firstStepWithProblem(steps, ['name', 'answers']), 'questions');
  assert.equal(firstStepWithProblem(steps, ['certificateDate', 'nationalId']), 'certificate');
  assert.equal(firstStepWithProblem(steps, ['nationalId', 'consent']), 'declaration');
  assert.equal(firstStepWithProblem(steps, ['signature']), 'sign');
  assert.equal(firstStepWithProblem(steps, []), null);
  assert.equal(firstStepWithProblem(['declaration', 'sign'], ['answers']), null);
});

test('progress counts the current step as reached and clamps', () => {
  assert.equal(stepProgressPercent(1, 3), 33);
  assert.equal(stepProgressPercent(3, 3), 100);
  assert.equal(stepProgressPercent(9, 3), 100);
  assert.equal(stepProgressPercent(0, 3), 33);
  assert.equal(stepProgressPercent(1, 0), 0);
  assert.equal(resolveStepState(0, 2), 'done');
  assert.equal(resolveStepState(1, 2), 'current');
  assert.equal(resolveStepState(2, 2), 'upcoming');
});

import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

test('Garmin screens form three steps on milky cards and the success screen owns its sync timer', () => {
  assert.match(read('src/app/screens/ConnectGarmin.tsx'), /<GarminScreenFrame\s+step=\{1\}/);
  assert.match(read('src/app/screens/GarminLoading.tsx'), /<GarminScreenFrame step=\{2\}>/);
  const success = read('src/app/screens/GarminSuccess.tsx');
  assert.match(success, /<GarminScreenFrame step=\{3\}>/);
  assert.match(success, /const \[elapsedMs, setElapsedMs\] = useState\(0\)/);
  assert.match(success, /const shownAt = useRef\(/);
  for (const file of ['ConnectGarmin', 'GarminLoading', 'GarminSuccess', 'GarminError', 'Login']) {
    assert.doesNotMatch(read(`src/app/screens/${file}.tsx`), /g-solid/, `${file} uses the milky GlassCard`);
  }
  assert.match(read('src/app/screens/ConnectGarmin.tsx'), /to="\/profile"/);
});

test('health declaration renders one step at a time with a stepper', () => {
  const screen = read('src/app/screens/HealthDeclaration.tsx');
  assert.match(screen, /<AuthStepper/);
  assert.match(screen, /declarationSteps\(text, needsCertificate\)/);
  assert.match(screen, /stepId === 'questions'/);
  assert.match(screen, /stepId === 'certificate'/);
  assert.match(screen, /stepId === 'declaration'/);
  assert.match(screen, /stepId === 'sign'/);
});

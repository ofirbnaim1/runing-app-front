import assert from 'node:assert/strict';
import test from 'node:test';
import { declarationSteps, firstStepWithProblem, problemsForStep, problemStep } from './healthDeclarationSteps.ts';
import { stepProgressPercent, resolveStepState } from '../components/auth/auth-steps.ts';

test('the questionnaire step exists only when there are questions; the certificate step only after a "yes"', () => {
  assert.deepEqual(declarationSteps({ questions: [{}] }), ['questions', 'declaration', 'sign']);
  assert.deepEqual(declarationSteps({ questions: [{}] }, true), ['questions', 'certificate', 'declaration', 'sign']);
  assert.deepEqual(declarationSteps({ questions: [] }), ['declaration', 'sign']);
  assert.deepEqual(declarationSteps({ questions: [] }, true), ['declaration', 'sign']);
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

test('sending scrolls to the earliest section with a problem', () => {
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

test('Garmin screens form two steps on milky cards; the success route only verifies and goes Home', () => {
  assert.match(read('src/app/screens/ConnectGarmin.tsx'), /<GarminScreenFrame\s+step=\{1\}/);
  assert.match(read('src/app/screens/GarminLoading.tsx'), /<GarminScreenFrame step=\{2\}>/);
  assert.match(read('src/app/components/auth/GarminScreenFrame.tsx'), /GARMIN_STEPS = \[tk\('Connect'\), tk\('Finish'\)\]/);
  const success = read('src/app/screens/GarminSuccess.tsx');
  assert.match(success, /navigate\('\/', \{ replace: true, state: GARMIN_CONNECTED_STATE \}\)/);
  for (const file of ['ConnectGarmin', 'GarminLoading', 'GarminSuccess', 'GarminError', 'Login']) {
    assert.doesNotMatch(read(`src/app/screens/${file}.tsx`), /g-solid/, `${file} uses the milky GlassCard`);
  }
});

test('health declaration is one page: all sections, one confirm checkbox, one "Confirm and continue"', () => {
  const screen = read('src/app/screens/HealthDeclaration.tsx');
  assert.doesNotMatch(screen, /<AuthStepper/);
  assert.doesNotMatch(screen, /stepId/);
  assert.match(screen, /declarationSteps\(text, needsCertificate\)/);
  assert.match(screen, /t\('I read it and my declaration is true'\)/);
  assert.match(screen, /t\('Confirm and continue'\)/);
  assert.match(screen, /if \(target\) scrollToSection\(target\)/);
});

// Step structure of the health declaration: part A (questionnaire), the medical certificate (only after a
// "yes"), part B (declaration) and details with the signature. The backend takes one signed submission,
// so the steps are client-side state: this only decides which step owns which problem.
import type { DeclarationProblem } from './healthDeclaration.ts';

export type DeclarationStepId = 'questions' | 'certificate' | 'declaration' | 'sign';

/** The steps in order. The questionnaire is skipped when there are no questions; the certificate step exists only after a "yes". */
export function declarationSteps(text: { questions: readonly unknown[] }, needsCertificate = false): DeclarationStepId[] {
  const steps: DeclarationStepId[] = [];
  if (text.questions.length > 0) {
    steps.push('questions');
    if (needsCertificate) steps.push('certificate');
  }
  steps.push('declaration', 'sign');
  return steps;
}

/** The steps shown in the progress indicator: the certificate is part of step 1, not a step of its own. */
export function progressSteps(text: { questions: readonly unknown[] }): DeclarationStepId[] {
  return declarationSteps(text, false);
}

/** 1-based position of a step in the progress indicator. */
export function progressPosition(step: DeclarationStepId, text: { questions: readonly unknown[] }): number {
  const shown = progressSteps(text);
  const key: DeclarationStepId = step === 'certificate' ? 'questions' : step;
  return Math.max(1, shown.indexOf(key) + 1);
}

export function problemStep(problem: DeclarationProblem): DeclarationStepId {
  switch (problem) {
    case 'answers': return 'questions';
    case 'certificate':
    case 'certificateDate': return 'certificate';
    case 'consent': return 'declaration';
    default: return 'sign';
  }
}

export function problemsForStep(step: DeclarationStepId, problems: readonly DeclarationProblem[]): DeclarationProblem[] {
  return problems.filter((problem) => problemStep(problem) === step);
}

/** The earliest step that still has a problem, or null when the form can be sent. */
export function firstStepWithProblem(steps: readonly DeclarationStepId[], problems: readonly DeclarationProblem[]): DeclarationStepId | null {
  return steps.find((step) => problemsForStep(step, problems).length > 0) ?? null;
}

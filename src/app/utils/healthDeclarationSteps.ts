// Sections of the one-page health declaration: part A (questionnaire), the medical certificate (only after a
// "yes"), part B (declaration) and details with the signature. This decides which section owns which problem,
// so a send with problems scrolls to the first one.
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

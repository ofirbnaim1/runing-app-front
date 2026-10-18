// Step structure of the health declaration (read, questionnaire, sign). The backend takes one signed
// submission, so the steps are client-side state: this only decides which step owns which problem.
import type { DeclarationProblem } from './healthDeclaration.ts';

export type DeclarationStepId = 'read' | 'questions' | 'sign';

/** The questionnaire step is skipped when the declaration has no questions. */
export function declarationSteps(text: { questions: readonly unknown[] }): DeclarationStepId[] {
  return text.questions.length > 0 ? ['read', 'questions', 'sign'] : ['read', 'sign'];
}

export function problemStep(problem: DeclarationProblem): DeclarationStepId {
  return problem === 'answers' ? 'questions' : 'sign';
}

export function problemsForStep(step: DeclarationStepId, problems: readonly DeclarationProblem[]): DeclarationProblem[] {
  return problems.filter((problem) => problemStep(problem) === step);
}

/** The earliest step that still has a problem, or null when the form can be sent. */
export function firstStepWithProblem(steps: readonly DeclarationStepId[], problems: readonly DeclarationProblem[]): DeclarationStepId | null {
  return steps.find((step) => problemsForStep(step, problems).length > 0) ?? null;
}

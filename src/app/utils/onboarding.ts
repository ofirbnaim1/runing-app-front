// First-run onboarding of a new athlete: pure helpers (gate, steps, request), so they run under `node --test`.
import { tk } from '../i18n/i18n.ts';
import type { AuthMeDto, CompleteOnboardingRequestDto, OnboardingDistance, OnboardingNoResultChoice, OnboardingPaceSource } from '../api/contracts';

export const ONBOARDING_PATH = '/onboarding';

/** The whole first-run path, including the two forced screens before it (password, health declaration). */
export const ONBOARDING_STEPS = [tk('Password'), tk('Health declaration'), 'Garmin', tk('Latest result'), tk('Notifications')] as const;
export type OnboardingStage = 'garmin' | 'result' | 'notifications' | 'done';
const STAGE_STEP: Record<OnboardingStage, number> = { garmin: 3, result: 4, notifications: 5, done: 6 };

export function onboardingStepOf(stage: OnboardingStage): number {
  return STAGE_STEP[stage];
}

/** New athletes only: the server says so in auth/me. */
export function isOnboardingRequired(auth: Pick<AuthMeDto, 'onboarding'> | null | undefined): boolean {
  return Boolean(auth?.onboarding?.required);
}

export const ONBOARDING_DISTANCES: readonly { value: OnboardingDistance; label: string }[] = [
  { value: '5k', label: tk('5 km') },
  { value: '10k', label: tk('10 km') },
  { value: 'half', label: tk('Half marathon') },
  { value: 'marathon', label: tk('Marathon') },
];

/** Same rule as the backend (RaceResultRules.WindowMonths): a result older than six months gives provisional paces. */
export function isOlderThanSixMonths(date: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  const [y, m, d] = today.split('-').map(Number);
  const limit = new Date(Date.UTC(y, m - 1 - 6, d));
  // AddMonths clamps to the month's last day (Aug 31 - 6 months = Feb 28/29).
  if (limit.getUTCDate() !== d) limit.setUTCDate(0);
  return date < limit.toISOString().slice(0, 10);
}

export type OnboardingAnswers =
  | { kind: 'result'; distance: OnboardingDistance | ''; timeSeconds: number | null; date: string }
  | { kind: 'none'; choice: OnboardingNoResultChoice | ''; thresholdPaceSeconds: number | null };

/** The request, or null while something required is missing. */
export function buildOnboardingRequest(answers: OnboardingAnswers, today: string): CompleteOnboardingRequestDto | null {
  if (answers.kind === 'result') {
    const { distance, timeSeconds, date } = answers;
    if (!distance || !timeSeconds || timeSeconds <= 0 || !date || date > today) return null;
    return { result: { distance, timeSeconds, date } };
  }
  if (!answers.choice) return null;
  if (answers.choice === 'threshold') {
    return answers.thresholdPaceSeconds ? { noResultChoice: 'threshold', thresholdPaceSeconds: answers.thresholdPaceSeconds } : null;
  }
  return { noResultChoice: answers.choice };
}

/** What happens next, on the last screen (no paces: the coach sets them). */
export function onboardingNextStep(source: OnboardingPaceSource | ''): string {
  switch (source) {
    case 'recent_result': return tk('Your coach will review the result and set your training paces.');
    case 'old_result': return tk('Your coach will set provisional paces from this result and schedule a test run with you.');
    case 'garmin': return tk('Your coach will set your paces from the VO2max your watch measures.');
    case 'threshold': return tk('Your coach will review your threshold pace and set your training paces.');
    case 'test_run': return tk('Your coach will schedule a short test run with you to set your paces.');
    default: return tk('Your coach will set your training paces.');
  }
}

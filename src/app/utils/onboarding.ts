// First-run onboarding of a new athlete: pure helpers (gate, steps, request), so they run under `node --test`.
import { tk } from '../i18n/i18n.ts';
import type { AuthMeDto, CompleteOnboardingRequestDto, OnboardingDistance, OnboardingNoResultChoice } from '../api/contracts';

export const ONBOARDING_PATH = '/onboarding';

/** The whole first-run path, including the two forced screens before it (password, health declaration). */
export const ONBOARDING_STEPS = [tk('Password'), tk('Health declaration'), 'Garmin', tk('Intake'), tk('Notifications')] as const;
export type OnboardingStage = 'garmin' | 'intake' | 'notifications' | 'done';
const STAGE_STEP: Record<OnboardingStage, number> = { garmin: 3, intake: 4, notifications: 5, done: 6 };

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
  { value: '15k', label: tk('15 km') },
  { value: 'half', label: tk('Half marathon') },
  { value: 'marathon', label: tk('Marathon') },
];

export type OnboardingAnswers =
  | { kind: 'result'; distance: OnboardingDistance | ''; timeSeconds: number | null; date: string }
  | { kind: 'none'; choice: OnboardingNoResultChoice | ''; paceSeconds: number | null };

/** Same bounds as the server: anything outside is a typo, not an easy pace. */
export const EASY_PACE_RANGE = { min: 240, max: 720 } as const;

/** The request, or null while something required is missing. */
export function buildOnboardingRequest(answers: OnboardingAnswers, today: string): CompleteOnboardingRequestDto | null {
  if (answers.kind === 'result') {
    const { distance, timeSeconds, date } = answers;
    if (!distance || !timeSeconds || timeSeconds <= 0 || !date || date > today) return null;
    return { result: { distance, timeSeconds, date } };
  }
  if (answers.choice === 'unknown') return { noResultChoice: 'unknown' };
  if (!answers.choice || !answers.paceSeconds) return null;
  return answers.choice === 'threshold'
    ? { noResultChoice: 'threshold', thresholdPaceSeconds: answers.paceSeconds }
    : { noResultChoice: 'easy', easyPaceSeconds: answers.paceSeconds };
}

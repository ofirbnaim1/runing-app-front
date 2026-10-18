// Pure helpers for the step-by-step signed-in-but-not-in-the-app screens (Garmin connect, health declaration).

export type AuthStepState = 'done' | 'current' | 'upcoming';

/** Progress bar width: the current step counts as reached, so step 1 of 3 is 33%. */
export function stepProgressPercent(current: number, total: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((Math.min(Math.max(current, 1), total) / total) * 100);
}

/** `current` is 1-based. */
export function resolveStepState(index: number, current: number): AuthStepState {
  const position = index + 1;
  if (position < current) return 'done';
  return position === current ? 'current' : 'upcoming';
}

export const COACH_EFFORT_OPTIONS = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'fast', label: 'Fast' },
  { value: 'walk', label: 'Walk' },
] as const;

export type CoachEffortLevel = (typeof COACH_EFFORT_OPTIONS)[number]['value'];

export function normalizeCoachEffortLevel(value: string): CoachEffortLevel | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'med') {
    return 'medium';
  }

  return COACH_EFFORT_OPTIONS.find((option) => option.value === normalized)?.value ?? null;
}

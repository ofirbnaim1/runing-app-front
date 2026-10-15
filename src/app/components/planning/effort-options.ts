import { tk } from '../../i18n/i18n.ts';

export const COACH_EFFORT_OPTIONS = [
  { value: 'easy', label: tk('Easy') },
  { value: 'medium', label: tk('Medium') },
  { value: 'fast', label: tk('Fast') },
  { value: 'walk', label: tk('Walk') },
] as const;

export type CoachEffortLevel = (typeof COACH_EFFORT_OPTIONS)[number]['value'];

export function normalizeCoachEffortLevel(value: string): CoachEffortLevel | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'med') {
    return 'medium';
  }

  return COACH_EFFORT_OPTIONS.find((option) => option.value === normalized)?.value ?? null;
}

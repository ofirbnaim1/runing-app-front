export const VDOT_TARGET_OPTIONS = [
  { value: 'vdot_easy', label: 'Easy' },
  { value: 'vdot_marathon', label: 'Marathon' },
  { value: 'vdot_threshold', label: 'Threshold' },
  { value: 'vdot_interval', label: 'Interval' },
  { value: 'vdot_repetition', label: 'Repetition' },
] as const;

export type VdotTarget = (typeof VDOT_TARGET_OPTIONS)[number]['value'];

export function isVdotTarget(value: string | null | undefined): value is VdotTarget {
  return VDOT_TARGET_OPTIONS.some((option) => option.value === value?.trim().toLowerCase());
}

export function formatVdotTargetLabel(value: string) {
  return VDOT_TARGET_OPTIONS.find((option) => option.value === value.trim().toLowerCase())?.label ?? '';
}

import { t, tk } from '../../i18n/i18n.ts';

export const VDOT_TARGET_OPTIONS = [
  { value: 'vdot_easy', label: tk('Easy') },
  { value: 'vdot_marathon', label: tk('Marathon') },
  { value: 'vdot_half', label: tk('Half-marathon pace') },
  { value: 'vdot_threshold', label: tk('Threshold') },
  { value: 'vdot_10k', label: tk('10K pace') },
  { value: 'vdot_interval', label: tk('Interval') },
  { value: 'vdot_repetition', label: tk('Repetition') },
] as const;

export type VdotTarget = (typeof VDOT_TARGET_OPTIONS)[number]['value'];

export function isVdotTarget(value: string | null | undefined): value is VdotTarget {
  return VDOT_TARGET_OPTIONS.some((option) => option.value === value?.trim().toLowerCase());
}

export function formatVdotTargetLabel(value: string) {
  const label = VDOT_TARGET_OPTIONS.find((option) => option.value === value.trim().toLowerCase())?.label;
  return label ? t(label) : '';
}

import { t, tk } from '../../i18n/i18n.ts';

export const VDOT_TARGET_OPTIONS = [
  { value: 'vdot_easy', label: tk('Easy') },
  { value: 'vdot_marathon', label: tk('Marathon') },
  { value: 'vdot_half', label: tk('Half-marathon pace') },
  { value: 'vdot_threshold', label: tk('Threshold') },
  { value: 'vdot_10k', label: tk('10K pace') },
  { value: 'vdot_5k', label: tk('5K pace') },
  { value: 'vdot_interval', label: tk('Interval') },
  { value: 'vdot_repetition', label: tk('Repetition') },
] as const;

export type VdotTarget = (typeof VDOT_TARGET_OPTIONS)[number]['value'];

/** The server rejects a larger offset (WorkoutTargetResolutionService.MaxDanielsOffsetSeconds). */
export const MAX_VDOT_OFFSET_SECONDS = 60;
/** The offsets the builder offers as chips: −30..+30 s/km in 5 s steps (0 = the anchor itself). */
export const VDOT_OFFSET_CHOICES: ReadonlyArray<number> = [-30, -25, -20, -15, -10, -5, 0, 5, 10, 15, 20, 25, 30];

export type ParsedVdotTarget = { target: VdotTarget; offsetSeconds: number };

const VDOT_EXPRESSION = /^(vdot_[a-z0-9]+)(?:\s*([+-])\s*(\d{1,3})\s*s)?$/i;

/** True only for a bare Daniels identifier ("vdot_marathon"); see parseVdotTarget for "vdot_marathon+10s". */
export function isVdotTarget(value: string | null | undefined): value is VdotTarget {
  return VDOT_TARGET_OPTIONS.some((option) => option.value === value?.trim().toLowerCase());
}

/**
 * A Daniels target with an optional offset in seconds per km, the server syntax `vdot_<id>[±Ns]`
 * (positive = slower): "vdot_marathon+10s" → { target: 'vdot_marathon', offsetSeconds: 10 }. Null for anything else.
 */
export function parseVdotTarget(value: string | null | undefined): ParsedVdotTarget | null {
  const match = (value ?? '').trim().match(VDOT_EXPRESSION);
  if (!match) return null;
  const target = match[1].toLowerCase();
  if (!isVdotTarget(target)) return null;
  const offsetSeconds = match[2] ? Number(match[3]) * (match[2] === '-' ? -1 : 1) : 0;
  if (Math.abs(offsetSeconds) > MAX_VDOT_OFFSET_SECONDS) return null;
  return { target, offsetSeconds };
}

/** The stored target text: "vdot_marathon", "vdot_marathon+10s", "vdot_10k-15s". */
export function formatVdotTargetValue(target: VdotTarget, offsetSeconds = 0): string {
  const offset = Math.round(offsetSeconds);
  if (offset === 0) return target;
  return `${target}${offset > 0 ? '+' : '-'}${Math.abs(offset)}s`;
}

/** "+10s" / "−15s", isolated so it reads left to right inside Hebrew text; empty for 0. */
export function formatVdotOffset(offsetSeconds: number): string {
  if (!offsetSeconds) return '';
  return `⁦${offsetSeconds > 0 ? '+' : '−'}${Math.abs(offsetSeconds)}s⁩`;
}

/** "Marathon", or "Marathon +10s" with an offset; empty for anything that is not a Daniels target. */
export function formatVdotTargetLabel(value: string) {
  const parsed = parseVdotTarget(value);
  if (!parsed) return '';
  const label = VDOT_TARGET_OPTIONS.find((option) => option.value === parsed.target)?.label;
  if (!label) return '';
  const offset = formatVdotOffset(parsed.offsetSeconds);
  return offset ? `${t(label)} ${offset}` : t(label);
}

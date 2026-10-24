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
/** The server range for a percentage of the anchor speed (WorkoutTargetResolutionService.Min/MaxDanielsPercent). */
export const MIN_VDOT_PERCENT = 70;
export const MAX_VDOT_PERCENT = 120;
/** The advanced chips: a share of the anchor speed (100 = the anchor itself; 95 is slower, 105 faster). */
export const VDOT_PERCENT_CHOICES: ReadonlyArray<number> = [80, 85, 90, 95, 100, 105, 110];

/** `percent` is 100 without one; a target has an offset or a percentage, never both. */
export type ParsedVdotTarget = { target: VdotTarget; offsetSeconds: number; percent: number };

const VDOT_EXPRESSION = /^(vdot_[a-z0-9]+)(?:\s*([+-])\s*(\d{1,3})\s*s|\s*@\s*(\d{2,3})\s*%)?$/i;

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
  const percent = match[4] ? Number(match[4]) : 100;
  if (percent < MIN_VDOT_PERCENT || percent > MAX_VDOT_PERCENT) return null;
  return { target, offsetSeconds, percent };
}

/** The stored target text: "vdot_marathon", "vdot_marathon+10s", "vdot_10k-15s", "vdot_marathon@95%" (a percentage wins). */
export function formatVdotTargetValue(target: VdotTarget, offsetSeconds = 0, percent = 100): string {
  const share = Math.round(percent);
  if (share !== 100) return `${target}@${share}%`;
  const offset = Math.round(offsetSeconds);
  if (offset === 0) return target;
  return `${target}${offset > 0 ? '+' : '-'}${Math.abs(offset)}s`;
}

/** The anchor pace adjusted like the server: a percentage of the speed, else seconds added. Null when unknown. */
export function applyVdotAdjustment(basePace: number | null | undefined, parsed: Pick<ParsedVdotTarget, 'offsetSeconds' | 'percent'>): number | null {
  if (basePace == null || !Number.isFinite(basePace) || basePace <= 0) return null;
  const pace = parsed.percent !== 100 ? Math.round((basePace * 100) / parsed.percent) : basePace + parsed.offsetSeconds;
  return pace > 0 ? pace : null;
}

/** Daniels' share of VDOT (%VO2max) each anchor is run at. */
const VDOT_INTENSITY_PERCENT: Record<VdotTarget, number> = {
  vdot_easy: 70,
  vdot_marathon: 80,
  vdot_half: 85,
  vdot_threshold: 88,
  vdot_10k: 92,
  vdot_5k: 96,
  vdot_interval: 100,
  vdot_repetition: 105,
};
/** Each anchor's pace at VDOT 50 (s/km), to turn a seconds offset into a share of the speed. */
const VDOT50_PACE_SECONDS: Record<VdotTarget, number> = {
  vdot_easy: 320,
  vdot_marathon: 271,
  vdot_half: 260,
  vdot_threshold: 255,
  vdot_10k: 252,
  vdot_5k: 239,
  vdot_interval: 235,
  vdot_repetition: 220,
};

/** The target's intensity as a percentage of VDOT: the anchor's share, scaled by the speed of its adjustment. */
export function vdotIntensityPercent(parsed: ParsedVdotTarget): number {
  const base = VDOT_INTENSITY_PERCENT[parsed.target];
  if (parsed.percent !== 100) return Math.round((base * parsed.percent) / 100);
  const pace = VDOT50_PACE_SECONDS[parsed.target];
  return Math.round((base * pace) / (pace + parsed.offsetSeconds));
}

/** "95%" for a percentage, "+10s" for an offset, empty for the anchor itself. */
export function formatVdotAdjustment(parsed: Pick<ParsedVdotTarget, 'offsetSeconds' | 'percent'>): string {
  if (parsed.percent !== 100) return `⁦${parsed.percent}%⁩`;
  return formatVdotOffset(parsed.offsetSeconds);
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
  const adjustment = formatVdotAdjustment(parsed);
  return adjustment ? `${t(label)} ${adjustment}` : t(label);
}

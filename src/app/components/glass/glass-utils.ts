// Pure helpers behind the Glass components. No React imports, so they run under `node --test`.
import type { ExecutionStatus } from '../../api/execution-status';
import { tk } from '../../i18n/i18n.ts';
import { getExecutionStatusMeaning, getStatusTone, type StatusMeaning } from '../../utils/statusTone.ts';

/**
 * Status tones by meaning (see utils/statusTone.ts): good green, partial amber, bad red, planned
 * blue-grey, neutral grey, brand purple. `actual` and `missed` are legacy names for good and bad.
 */
export type GlassTone = StatusMeaning | 'actual' | 'missed';

/** Status -> badge tone. Completed is good (green); purple is kept for the brand. */
export const EXECUTION_STATUS_TONES: Readonly<Record<ExecutionStatus, GlassTone>> = {
  completed: getExecutionStatusMeaning('completed'),
  partial: getExecutionStatusMeaning('partial'),
  missed: getExecutionStatusMeaning('missed'),
  planned: getExecutionStatusMeaning('planned'),
  unplanned: getExecutionStatusMeaning('unplanned'),
  cancelled: getExecutionStatusMeaning('cancelled'),
};

export function getExecutionStatusTone(status: ExecutionStatus): GlassTone {
  return EXECUTION_STATUS_TONES[status] ?? 'neutral';
}

/** Badge class for a tone, by meaning: `actual` -> g-badge-good, `missed` -> g-badge-bad. */
export function getBadgeToneClass(tone: GlassTone): string {
  return getStatusTone(tone).badgeClass;
}

function finiteOrZero(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** value / max clamped to 0..1. A non-positive max gives 0. */
export function toFraction(value: number | null | undefined, max = 100): number {
  const safeMax = finiteOrZero(max);
  if (safeMax <= 0) {
    return 0;
  }

  return Math.min(1, Math.max(0, finiteOrZero(value) / safeMax));
}

/** value / max as a 0..100 percentage, rounded to one decimal. */
export function toPercent(value: number | null | undefined, max = 100): number {
  return Math.round(toFraction(value, max) * 1000) / 10;
}

export type RingGeometry = {
  size: number;
  center: number;
  radius: number;
  strokeWidth: number;
  circumference: number;
  fraction: number;
  /** Length of the filled arc. */
  dashLength: number;
  /** SVG stroke-dasharray for the progress circle. */
  dashArray: string;
};

/**
 * Font size for the text in a ring's centre: the default (a fifth of the ring) unless the text would not
 * fit inside the circle's stroke, in which case it shrinks so a long value such as "10:45" stays inside.
 */
export function ringLabelFontSize({ size, strokeWidth, label }: { size: number; strokeWidth: number; label: unknown }): number {
  const base = Math.max(14, Math.round(size * 0.2));
  if (typeof label !== 'string' && typeof label !== 'number') return base;
  const length = String(label).replace(/[\u200e\u200f\u2066-\u2069]/g, '').length;
  if (length === 0) return base;
  const inner = Math.max(0, size - 2 * Math.max(0, strokeWidth) - 12);
  // Digits are about 0.6em wide in the tabular face; keep a little air on both sides.
  return Math.max(11, Math.min(base, Math.floor(inner / (length * 0.6))));
}

/** Geometry for an SVG progress ring drawn in a `size` x `size` viewBox. */
export function computeRingGeometry({
  value,
  max = 100,
  size = 120,
  strokeWidth = 10,
}: {
  value: number | null | undefined;
  max?: number;
  size?: number;
  strokeWidth?: number;
}): RingGeometry {
  const safeSize = Math.max(1, finiteOrZero(size));
  const safeStroke = Math.min(safeSize / 2, Math.max(0, finiteOrZero(strokeWidth)));
  const radius = Math.max(0, (safeSize - safeStroke) / 2);
  const circumference = 2 * Math.PI * radius;
  const fraction = toFraction(value, max);
  const dashLength = circumference * fraction;
  const round = (n: number) => Math.round(n * 100) / 100;

  return {
    size: safeSize,
    center: safeSize / 2,
    radius: round(radius),
    strokeWidth: safeStroke,
    circumference: round(circumference),
    fraction,
    dashLength: round(dashLength),
    dashArray: `${round(dashLength)} ${round(circumference)}`,
  };
}

export const HR_ZONE_NAMES = [tk('Recovery'), tk('Easy'), tk('Steady'), tk('Threshold'), tk('VO2max')] as const;

export type HrZoneShare = {
  zone: 1 | 2 | 3 | 4 | 5;
  name: (typeof HR_ZONE_NAMES)[number];
  minutes: number;
  /** Whole-number share; the five shares sum to 100 when there is any time in zone. */
  percent: number;
};

/**
 * Splits minutes-in-zone into five whole-number percentages that always sum to 100
 * (largest remainder method). Missing, negative or non-numeric entries count as 0.
 */
export function computeZoneShares(minutes: ReadonlyArray<number | null | undefined>): { totalMinutes: number; zones: HrZoneShare[] } {
  const values = HR_ZONE_NAMES.map((_, index) => Math.max(0, finiteOrZero(minutes[index])));
  const totalMinutes = values.reduce((sum, value) => sum + value, 0);

  if (totalMinutes <= 0) {
    return {
      totalMinutes: 0,
      zones: values.map((value, index) => ({ zone: (index + 1) as HrZoneShare['zone'], name: HR_ZONE_NAMES[index], minutes: value, percent: 0 })),
    };
  }

  const raw = values.map((value) => (value / totalMinutes) * 100);
  const floors = raw.map(Math.floor);
  let remainder = 100 - floors.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, fraction: value - floors[index] }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);

  for (const { index } of order) {
    if (remainder <= 0) {
      break;
    }
    floors[index] += 1;
    remainder -= 1;
  }

  return {
    totalMinutes,
    zones: values.map((value, index) => ({ zone: (index + 1) as HrZoneShare['zone'], name: HR_ZONE_NAMES[index], minutes: value, percent: floors[index] })),
  };
}

/** Minutes as h:mm, the format used by the zone legend ("0:48", "2:05"). */
export function formatZoneDuration(minutes: number | null | undefined): string {
  const total = Math.max(0, Math.round(finiteOrZero(minutes)));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return `${hours}:${String(rest).padStart(2, '0')}`;
}

/** Up to two initials from a name, falling back to the email, then "U". */
export function getInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || '';
  const initials = source
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return initials || 'U';
}

/** First name for greetings ("Welcome, Maya"); for an email, the part before "@". */
export function getFirstName(name?: string | null, email?: string | null): string {
  const trimmedName = name?.trim();
  if (trimmedName) {
    if (trimmedName.includes('@') && !/\s/.test(trimmedName)) {
      return trimmedName.split('@')[0] || trimmedName;
    }
    return trimmedName.split(/\s+/)[0];
  }

  const trimmedEmail = email?.trim();
  return trimmedEmail ? trimmedEmail.split('@')[0] || trimmedEmail : '';
}

/**
 * Roving-focus index for radio-group style controls (SegmentedControl, ChipDock).
 * Arrow keys wrap, Home / End jump to the first / last option, and disabled options are skipped.
 * Returns the index to move to, or null when the key is not a navigation key or nothing is enabled.
 */
export function getRovingIndex(
  currentIndex: number,
  key: string,
  count: number,
  isDisabled: (index: number) => boolean = () => false,
): number | null {
  if (count <= 0) {
    return null;
  }

  const current = currentIndex >= 0 && currentIndex < count ? currentIndex : 0;
  let start: number;
  let step: 1 | -1;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      start = current + 1;
      step = 1;
      break;
    case 'ArrowLeft':
    case 'ArrowUp':
      start = current - 1;
      step = -1;
      break;
    case 'Home':
      start = 0;
      step = 1;
      break;
    case 'End':
      start = count - 1;
      step = -1;
      break;
    default:
      return null;
  }

  for (let offset = 0; offset < count; offset += 1) {
    const index = (((start + step * offset) % count) + count) % count;
    if (!isDisabled(index)) {
      return index;
    }
  }

  return null;
}

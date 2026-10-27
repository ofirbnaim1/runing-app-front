// Shared run-metric formatting. Every pace, duration and distance shown in the app goes through
// these functions so they look the same on every screen:
//   pace      "5:30 /km"   (no leading zero, unit always shown)
//   duration  "1:05:09" from one hour, "45:00" / "5:09" below
//   distance  "10.24 km"   (two decimals, unit always shown)
// Missing values render as EMPTY_METRIC. Units use a non-breaking space so cells never wrap
// between the number and the unit.

import { ltr, t, tk } from '../i18n/i18n.ts';

export const EMPTY_METRIC = '\u2014';
const UNIT_SPACE = '\u00a0';

function padTwo(value: number) {
  return value.toString().padStart(2, '0');
}

function isPositiveFinite(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

function toPaceClock(secondsPerKm: number) {
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${padTwo(total % 60)}`;
}

/** The clock alone ("10:45"), left-to-right isolated, without the unit; for tight spots such as a ring centre. */
export function formatPaceClock(secondsPerKm: number | null | undefined) {
  return isPositiveFinite(secondsPerKm) ? ltr(toPaceClock(secondsPerKm)) : EMPTY_METRIC;
}

export function formatPace(secondsPerKm: number | null | undefined) {
  return isPositiveFinite(secondsPerKm) ? `${ltr(toPaceClock(secondsPerKm))}${UNIT_SPACE}${t('/km')}` : EMPTY_METRIC;
}

// Target range as "4:10-4:20 /km" with an en dash (faster bound first); a single pace when the bounds round to
// the same second or only one bound is known.
export function formatPaceRange(minSecondsPerKm: number | null | undefined, maxSecondsPerKm: number | null | undefined) {
  const hasMin = isPositiveFinite(minSecondsPerKm);
  const hasMax = isPositiveFinite(maxSecondsPerKm);
  if (!hasMin || !hasMax) return formatPace(hasMin ? minSecondsPerKm : maxSecondsPerKm);

  const fast = Math.min(minSecondsPerKm, maxSecondsPerKm);
  const slow = Math.max(minSecondsPerKm, maxSecondsPerKm);
  if (Math.round(fast) === Math.round(slow)) return formatPace(fast);
  return `${ltr(`${toPaceClock(fast)}–${toPaceClock(slow)}`)}${UNIT_SPACE}${t('/km')}`;
}

const PACE_TEXT_PATTERN = /^(\d{1,2}):([0-5]\d)(?:\s*[-\u2013]\s*(\d{1,2}):([0-5]\d))?\s*(?:min\s*)?(?:\/\s*km)?$/i;

// Pace text from the API ("05:30", "5:30/km", "4:10-4:20") in the canonical format. Text that is
// not a pace (e.g. "HR 150 bpm") is returned unchanged.
export function formatPaceText(value: string | null | undefined) {
  const text = (value || '').trim();
  if (!text) return EMPTY_METRIC;
  const match = text.match(PACE_TEXT_PATTERN);
  if (!match) return text;

  const first = Number(match[1]) * 60 + Number(match[2]);
  if (match[3] == null) return formatPace(first);
  return formatPaceRange(first, Number(match[3]) * 60 + Number(match[4]));
}

export function formatDuration(totalSeconds: number | null | undefined) {
  if (totalSeconds == null || !Number.isFinite(totalSeconds) || totalSeconds < 0) return EMPTY_METRIC;
  const total = Math.round(totalSeconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${padTwo(minutes)}:${padTwo(seconds)}` : `${minutes}:${padTwo(seconds)}`;
}

/**
 * A step/segment length written with unit letters attached to the number: whole minutes "30m", under two minutes
 * "20s" / "90s", two minutes or more with seconds "2m30s". Clock values (paces, totals) keep formatDuration.
 */
export function formatDurationUnits(totalSeconds: number | null | undefined) {
  if (totalSeconds == null || !Number.isFinite(totalSeconds) || totalSeconds < 0) return EMPTY_METRIC;
  const total = Math.round(totalSeconds);
  if (total === 0) return '0s';
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (seconds === 0) return `${minutes}m`;
  if (total < 120) return `${total}s`;
  return `${minutes}m${seconds}s`;
}

// Duration text from the API ("00:03:02", "45:00") in the canonical format; other text unchanged.
export function formatDurationText(value: string | null | undefined) {
  const text = (value || '').trim();
  if (!text) return EMPTY_METRIC;
  const match = text.match(/^(?:(\d+):)?([0-5]?\d):([0-5]\d)$/);
  if (!match) return text;
  return formatDuration(Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]));
}

// Distance in km without the unit ("10.24"), for layouts that render "km" separately.
export function formatDistanceValue(km: number | null | undefined) {
  if (km == null || !Number.isFinite(km) || km < 0) return EMPTY_METRIC;
  return (Math.round(km * 100) / 100).toFixed(2);
}

export function formatDistance(km: number | null | undefined) {
  const value = formatDistanceValue(km);
  return value === EMPTY_METRIC ? value : `${value}${UNIT_SPACE}${t('km')}`;
}

/** Planned distance with one decimal ("12.5 km"): the precision of workout codes and library totals. */
export function formatPlannedDistance(km: number | null | undefined) {
  if (km == null || !Number.isFinite(km) || km < 0) return EMPTY_METRIC;
  return `${(Math.round(km * 10) / 10).toFixed(1)}${UNIT_SPACE}${t('km')}`;
}

function padDatePart(value: number) {
  return value.toString().padStart(2, '0');
}

function parseDateLike(value: string | Date) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  const isoDateMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateMatch) {
    const [, year, month, day] = isoDateMatch;
    return new Date(Number.parseInt(year, 10), Number.parseInt(month, 10) - 1, Number.parseInt(day, 10));
  }

  const israeliDateMatch = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (israeliDateMatch) {
    const [, day, month, year] = israeliDateMatch;
    return new Date(Number.parseInt(year, 10), Number.parseInt(month, 10) - 1, Number.parseInt(day, 10));
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatAppDate(value: string | Date | null | undefined) {
  if (!value) {
    return '';
  }

  const parsed = parseDateLike(value);
  if (!parsed) {
    return typeof value === 'string' ? value : '';
  }

  return `${padDatePart(parsed.getDate())}/${padDatePart(parsed.getMonth() + 1)}/${parsed.getFullYear()}`;
}

export function formatAppDateShortYear(value: string | Date | null | undefined) {
  if (!value) {
    return '';
  }

  const parsed = parseDateLike(value);
  if (!parsed) {
    return typeof value === 'string' ? value : '';
  }

  return `${padDatePart(parsed.getDate())}/${padDatePart(parsed.getMonth() + 1)}/${padDatePart(parsed.getFullYear() % 100)}`;
}

export function formatWeekRangeCompact(start: string | Date | null | undefined, end: string | Date | null | undefined) {
  const startLabel = formatAppDateShortYear(start);
  const endLabel = formatAppDateShortYear(end);

  if (!startLabel || !endLabel) {
    return startLabel || endLabel;
  }

  return ltr(`${startLabel}-${endLabel}`);
}

export function formatAppDateTime(value: string | Date | null | undefined) {
  if (!value) {
    return '';
  }

  const parsed = parseDateLike(value);
  if (!parsed) {
    return typeof value === 'string' ? value : '';
  }

  return `${formatAppDate(parsed)} ${padDatePart(parsed.getHours())}:${padDatePart(parsed.getMinutes())}`;
}

export function formatUserRole(value: string | null | undefined, fallback = tk('Account')) {
  const normalized = (value || '').trim().toLowerCase();
  if (!normalized) {
    return t(fallback);
  }

  const knownRoles: Record<string, string> = {
    admin: t('Admin'),
    athlete: t('Athlete'),
    coach: t('Coach'),
    global_owner: t('Owner'),
    owner: t('Owner'),
  };

  if (knownRoles[normalized]) {
    return knownRoles[normalized];
  }

  return normalized
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

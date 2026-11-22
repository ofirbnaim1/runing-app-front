import type { AthleteTrainingProfileDto, HrZoneDto, VdotPaceRowDto, VdotSummaryDto } from '../api/contracts';
import { ltr, t, tk } from '../i18n/i18n.ts';
import { formatAppDate } from './formatters.ts';
import { formatProfileTime } from './profileTimeValidation.ts';

// D5 profile helpers: heart-rate input validation (mirrors the PUT /api/profile/me rules) and
// display mapping for the HR zones card and the VDOT pace table. Pure, unit-tested.

export const RESTING_HR_RANGE = { min: 25, max: 120 } as const;
export const LTHR_RANGE = { min: 80, max: 230 } as const;

export const HR_ZONE_DISPLAY_NAMES = [tk('Recovery'), tk('Easy'), tk('Steady'), tk('Threshold'), tk('VO2max')] as const;

export type HeartRateInputs = {
  maxHr: string;
  restingHr: string;
  lthr: string;
};

export type HeartRateField = keyof HeartRateInputs;

export type HeartRateValidation = {
  values: { maxHr: number | null; restingHr: number | null; lthr: number | null };
  errors: Partial<Record<HeartRateField, string>>;
};

const FIELD_LABEL: Record<HeartRateField, string> = {
  maxHr: tk('Max HR'),
  restingHr: tk('Resting HR'),
  lthr: tk('LTHR'),
};

function parseBpm(raw: string): number | null | 'invalid' {
  const normalized = raw.trim();
  if (!normalized) return null;
  if (!/^\d+$/.test(normalized)) return 'invalid';
  return Number(normalized);
}

/**
 * Parses the three heart-rate inputs and returns per-field messages.
 * Rules: whole bpm; resting 25-120; LTHR 80-230; resting < LTHR < max and resting < max
 * whenever both sides of a comparison are filled. Empty means "not set".
 */
export function validateHeartRateInputs(inputs: HeartRateInputs): HeartRateValidation {
  const errors: HeartRateValidation['errors'] = {};
  const values: HeartRateValidation['values'] = { maxHr: null, restingHr: null, lthr: null };

  (Object.keys(FIELD_LABEL) as HeartRateField[]).forEach((field) => {
    const parsed = parseBpm(inputs[field] ?? '');
    if (parsed === 'invalid') {
      errors[field] = t('{label} must be a whole number of beats per minute.', { label: t(FIELD_LABEL[field]) });
      return;
    }
    values[field] = parsed;
  });

  if (values.restingHr != null && !errors.restingHr
    && (values.restingHr < RESTING_HR_RANGE.min || values.restingHr > RESTING_HR_RANGE.max)) {
    errors.restingHr = t('Resting HR must be between {min} and {max} bpm.', { min: RESTING_HR_RANGE.min, max: RESTING_HR_RANGE.max });
  }
  if (values.lthr != null && !errors.lthr && (values.lthr < LTHR_RANGE.min || values.lthr > LTHR_RANGE.max)) {
    errors.lthr = t('LTHR must be between {min} and {max} bpm.', { min: LTHR_RANGE.min, max: LTHR_RANGE.max });
  }

  const { maxHr, restingHr, lthr } = values;
  if (!errors.restingHr && !errors.lthr && restingHr != null && lthr != null && restingHr >= lthr) {
    errors.lthr = t('LTHR must be higher than resting HR.');
  }
  if (!errors.lthr && !errors.maxHr && lthr != null && maxHr != null && lthr >= maxHr) {
    errors.lthr = t('LTHR must be lower than max HR.');
  }
  if (!errors.restingHr && !errors.maxHr && restingHr != null && maxHr != null && restingHr >= maxHr) {
    errors.restingHr = t('Resting HR must be lower than max HR.');
  }

  return { values, errors };
}

export function hasHeartRateErrors(validation: HeartRateValidation) {
  return Object.keys(validation.errors).length > 0;
}

const METHOD_LABEL: Record<string, string> = {
  custom: tk('Set by your coach'),
  lthr: tk('From LTHR'),
  hrr: tk('Karvonen (heart-rate reserve)'),
  max_hr: tk('% of max HR'),
  estimated: tk('Estimated from age'),
  none: tk('Not available'),
};

export function describeZoneMethod(method: string | null | undefined) {
  const key = (method || '').trim().toLowerCase();
  return t(METHOD_LABEL[key] ?? tk('Calculated'));
}

export function formatZoneRange(lowBpm: number | null | undefined, highBpm: number | null | undefined) {
  const low = typeof lowBpm === 'number' && Number.isFinite(lowBpm) ? Math.round(lowBpm) : null;
  const high = typeof highBpm === 'number' && Number.isFinite(highBpm) ? Math.round(highBpm) : null;
  if (low != null && high != null) return `${ltr(`${low}–${high}`)} ${t('bpm')}`;
  if (high != null) return `≤ ${high} ${t('bpm')}`;
  if (low != null) return `≥ ${low} ${t('bpm')}`;
  return '—';
}

export type ZoneDisplayRow = {
  zone: 1 | 2 | 3 | 4 | 5;
  name: string;
  range: string;
  colorClass: string;
};

/** Always five rows (Z1..Z5) in order; missing zones show "—". Returns [] when zones are unavailable. */
export function mapZonesForDisplay(profile: AthleteTrainingProfileDto | null | undefined): ZoneDisplayRow[] {
  const set = profile?.zones;
  const zones = Array.isArray(set?.zones) ? set.zones : [];
  if (!set || set.available === false || zones.length === 0) return [];

  const byZone = new Map<number, HrZoneDto>();
  zones.forEach((zone, index) => {
    const number = Number.isInteger(zone?.zone) && zone.zone >= 1 && zone.zone <= 5 ? zone.zone : index + 1;
    if (!byZone.has(number)) byZone.set(number, zone);
  });

  return HR_ZONE_DISPLAY_NAMES.map((fallbackName, index) => {
    const zoneNumber = (index + 1) as ZoneDisplayRow['zone'];
    const zone = byZone.get(zoneNumber);
    return {
      zone: zoneNumber,
      name: t(zone?.name?.trim() || fallbackName),
      range: zone ? formatZoneRange(zone.lowBpm, zone.highBpm) : '—',
      colorClass: `g-z${zoneNumber}`,
    };
  });
}

export type PaceDisplayRow = {
  code: string;
  name: string;
  pace: string;
  zoneLabel: string | null;
  zoneColorClass: string | null;
};

function formatSecondsPerKm(seconds: number) {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}${t('/km')}`;
}

function formatPaceCell(row: VdotPaceRowDto) {
  const display = row.display?.trim();
  if (display) return display.replace(/(\d)-(\d)/, '$1–$2');
  const low = row.paceLowSecondsPerKm;
  const high = row.paceHighSecondsPerKm;
  if (typeof low === 'number' && typeof high === 'number' && low > 0 && high > 0) {
    return `${formatSecondsPerKm(low).replace(t('/km'), '')}–${formatSecondsPerKm(high)}`;
  }
  if (typeof row.paceSecondsPerKm === 'number' && row.paceSecondsPerKm > 0) return formatSecondsPerKm(row.paceSecondsPerKm);
  return '—';
}

export function mapPaceTableForDisplay(profile: AthleteTrainingProfileDto | null | undefined): PaceDisplayRow[] {
  const rows = Array.isArray(profile?.paceTable) ? profile.paceTable : [];
  return rows
    .filter((row): row is VdotPaceRowDto => Boolean(row && typeof row.code === 'string' && row.code.trim()))
    .map((row) => {
      const zone = Number.isInteger(row.zone) && (row.zone as number) >= 1 && (row.zone as number) <= 5 ? (row.zone as number) : null;
      const zoneName = row.zoneName?.trim() || (zone ? HR_ZONE_DISPLAY_NAMES[zone - 1] : '');
      return {
        code: row.code.trim(),
        name: t(row.name?.trim() || row.code.trim()),
        pace: formatPaceCell(row),
        zoneLabel: zone ? `Z${zone}${zoneName ? ` ${t(zoneName)}` : ''}` : null,
        zoneColorClass: zone ? `g-z${zone}` : null,
      };
    });
}

export function formatVdotValue(vdot: VdotSummaryDto | null | undefined) {
  if (!vdot || typeof vdot.value !== 'number' || !Number.isFinite(vdot.value)) return null;
  return Number.isInteger(vdot.value) ? String(vdot.value) : vdot.value.toFixed(1);
}

const SOURCE_DISTANCE_LABEL: Record<string, string> = {
  '5k': tk('5K'),
  '10k': tk('10K'),
  '15k': tk('15K'),
  half: tk('Half marathon'),
  marathon: tk('Marathon'),
};

/** Which personal record the paces come from, e.g. "From a personal record · 10 km · 41:20 · 12.10.2026". */
export function describeVdotSource(vdot: VdotSummaryDto | null | undefined) {
  if (!vdot) return '';
  if (vdot.isProvisional || vdot.source === 'threshold_pace' || vdot.source === 'base_pace') return t('Estimate from your threshold pace');
  if (vdot.source === 'recent_race' && vdot.sourceDistance && vdot.sourceTimeSeconds) {
    const distance = SOURCE_DISTANCE_LABEL[vdot.sourceDistance];
    if (distance) {
      const clock = formatProfileTime(vdot.sourceTimeSeconds, vdot.sourceTimeSeconds >= 3600 ? 'h:mm:ss' : 'mm:ss');
      const parts = [t('From a personal record'), t(distance), ltr(clock)];
      if (vdot.sourceDate) parts.push(formatAppDate(vdot.sourceDate));
      return parts.join(' · ');
    }
  }
  if (vdot.source === 'recent_race') return vdot.sourceDate ? t('From your race on {date}', { date: vdot.sourceDate }) : t('From a recent race');
  return '';
}

/** The line under an athlete's paces: which personal record they come from (no fitness number). */
export function describePaceSource(profile: AthleteTrainingProfileDto | null | undefined) {
  return describeVdotSource(profile?.vdot);
}

/**
 * The training profile is optional on the Profile screen: 403 (not an athlete), 404 (no athlete
 * profile, or the endpoint is not deployed yet) and 501 hide the section instead of showing an error.
 */
export function isTrainingProfileUnavailable(error: unknown) {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  return status === 403 || status === 404 || status === 501;
}

export function formatDurationHms(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours <= 0) {
    return [minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
  }

  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
}

export function formatDistanceKmValue(totalKm: number) {
  if (!Number.isFinite(totalKm)) {
    return '0.00';
  }

  return totalKm.toFixed(2);
}

export function formatDistanceKm(totalKm: number) {
  if (!Number.isFinite(totalKm) || totalKm <= 0) {
    return '\u2014';
  }

  return `${formatDistanceKmValue(totalKm)} km`;
}

export function formatDistanceMeters(totalMeters: number) {
  if (!Number.isFinite(totalMeters) || totalMeters <= 0) {
    return '\u2014';
  }

  if (totalMeters < 1000) {
    return `${Math.round(totalMeters)} m`;
  }

  return formatDistanceKm(totalMeters / 1000);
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

  return `${startLabel}-${endLabel}`;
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

export function formatUserRole(value: string | null | undefined, fallback = 'Account') {
  const normalized = (value || '').trim().toLowerCase();
  if (!normalized) {
    return fallback;
  }

  const knownRoles: Record<string, string> = {
    admin: 'Admin',
    athlete: 'Athlete',
    coach: 'Coach',
    global_owner: 'Owner',
    owner: 'Owner',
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

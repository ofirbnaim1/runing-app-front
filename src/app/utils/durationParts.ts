// Hours / minutes / seconds of a goal time typed as "h:mm:ss" or "mm:ss". Pure, shared by the duration picker.

export type DurationParts = { hours: number; minutes: number; seconds: number };

/** "3:15:00" -> 3h 15m; "45:00" -> 45m. Null for anything that is not a valid time. */
export function parseDurationText(value: string | null | undefined): DurationParts | null {
  const text = (value ?? '').trim();
  if (!/^\d{1,2}(:\d{1,2}){1,2}$/.test(text)) return null;
  const numbers = text.split(':').map(Number);
  const [hours, minutes, seconds] = numbers.length === 3 ? numbers : [0, numbers[0], numbers[1]];
  if (minutes > 59 || seconds > 59) return null;
  return { hours, minutes, seconds };
}

/** Always "h:mm:ss", the format the backend and the validators accept. */
export function formatDurationParts({ hours, minutes, seconds }: DurationParts): string {
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Most digits the timer keypad keeps: hh mm ss. */
export const DURATION_MAX_DIGITS = 6;

/** The keypad digits behind a value, without leading zeros: "0:45:30" -> "4530", "1:45:00" -> "14500". */
export function durationDigits(value: string | null | undefined): string {
  const parts = parseDurationText(value);
  const raw = parts
    ? `${parts.hours}${String(parts.minutes).padStart(2, '0')}${String(parts.seconds).padStart(2, '0')}`
    : (value ?? '').replace(/\D/g, '');
  return raw.replace(/^0+/, '').slice(-DURATION_MAX_DIGITS);
}

/** Like a phone timer: a digit comes in on the right and pushes the others left; 'back' drops the last one. */
export function pushDurationDigit(digits: string, key: string): string {
  if (key === 'back') return digits.slice(0, -1);
  if (!/^\d+$/.test(key)) return digits;
  const next = `${digits}${key}`.replace(/^0+/, '');
  return next.length > DURATION_MAX_DIGITS ? digits : next;
}

/** "4530" -> "0:45:30". '' stays ''. Minutes or seconds above 59 come back as typed, so the validators reject them. */
export function durationTextFromDigits(digits: string): string {
  if (!digits) return '';
  const padded = digits.padStart(5, '0');
  const hours = Number(padded.slice(0, -4));
  return `${hours}:${padded.slice(-4, -2)}:${padded.slice(-2)}`;
}

/** Arrow keys: one part up or down, minutes and seconds wrap at 60, hours stay 0-23. */
export function stepDurationPart(value: string | null | undefined, part: keyof DurationParts, delta: number): string {
  const current = parseDurationText(value) ?? { hours: 0, minutes: 0, seconds: 0 };
  const next = part === 'hours'
    ? Math.min(23, Math.max(0, current.hours + delta))
    : (((current[part] + delta) % 60) + 60) % 60;
  return formatDurationParts({ ...current, [part]: next });
}

/** Changes one part, starting from 0:00:00 when nothing was set yet. */
export function withDurationPart(value: string | null | undefined, part: keyof DurationParts, next: number): string {
  const current = parseDurationText(value) ?? { hours: 0, minutes: 0, seconds: 0 };
  return formatDurationParts({ ...current, [part]: next });
}

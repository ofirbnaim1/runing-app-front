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

export const DURATION_HOUR_OPTIONS = Array.from({ length: 24 }, (_, index) => index);
export const DURATION_SIXTY_OPTIONS = Array.from({ length: 60 }, (_, index) => index);

/** Changes one part, starting from 0:00:00 when nothing was set yet. */
export function withDurationPart(value: string | null | undefined, part: keyof DurationParts, next: number): string {
  const current = parseDurationText(value) ?? { hours: 0, minutes: 0, seconds: 0 };
  return formatDurationParts({ ...current, [part]: next });
}

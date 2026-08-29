export type ProfileTimeFormat = 'mm:ss' | 'h:mm:ss' | 'flexible';

export function parseOptionalProfileTime(value: string, format: ProfileTimeFormat): number | null {
  const normalized = value.trim();
  if (!normalized) return null;

  const parts = normalized.split(':');
  const expectedParts = format === 'mm:ss' ? 2 : format === 'h:mm:ss' ? 3 : null;
  if ((expectedParts && parts.length !== expectedParts) || (!expectedParts && parts.length !== 2 && parts.length !== 3)) {
    throw new Error('invalid_format');
  }

  if (parts.some((part) => !/^\d+$/.test(part))) throw new Error('invalid_format');
  const numbers = parts.map(Number);
  if (numbers.slice(-2).some((part) => part > 59)) throw new Error('invalid_format');

  const seconds = parts.length === 2
    ? (numbers[0] * 60) + numbers[1]
    : (numbers[0] * 3600) + (numbers[1] * 60) + numbers[2];
  if (seconds <= 0) throw new Error('zero_time');
  return seconds;
}

export function formatProfileTime(seconds: number | null | undefined, format: 'mm:ss' | 'h:mm:ss') {
  if (!seconds || seconds <= 0) return '';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  if (format === 'mm:ss') {
    const totalMinutes = Math.floor(seconds / 60);
    return `${String(totalMinutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
  }
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}

export function validateOptionalTargetTime(value: string) {
  const normalized = value.trim();
  if (!normalized) return '';
  parseOptionalProfileTime(normalized, 'flexible');
  return normalized;
}

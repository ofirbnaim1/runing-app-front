import { t, tn } from '../i18n/i18n.ts';
import { parseDurationText } from './durationParts.ts';
import { formatPace } from './formatters.ts';

// Helpers for the grouped-list edit sheets (goal, running details, heart rate).

/** How many of `keys` differ from the baseline (trimmed text compare). */
export function countChangedFields<T extends Record<string, unknown>>(baseline: T | null, current: T, keys: ReadonlyArray<keyof T>): number {
  if (!baseline) return 0;
  return keys.filter((key) => String(baseline[key] ?? '').trim() !== String(current[key] ?? '').trim()).length;
}

/** The footer counter: "No changes", "1 change", "3 changes". */
export function changeCountLabel(count: number): string {
  return count > 0 ? tn(count, 'One change', '{count} changes') : t('No changes');
}

/** Whole days from `today` to `date` (both yyyy-mm-dd); null when either is not a day. */
export function daysUntil(date: string, today: string): number | null {
  const parse = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))) : NaN);
  const from = parse(today);
  const to = parse(date);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round((to - from) / 86_400_000);
}

/** The goal date hint: "In 11 weeks", "In 12 days", "Tomorrow", "Today"; empty for a past or missing date. */
export function goalDateHint(date: string, today: string): string {
  const days = daysUntil(date, today);
  if (days == null || days < 0) return '';
  if (days === 0) return t('Today');
  if (days === 1) return t('Tomorrow');
  if (days <= 21) return tn(days, 'In one day', '{count} days ahead');
  return tn(Math.floor(days / 7), 'In one week', '{count} weeks ahead');
}

/** The pace a goal time asks for over the distance ("4:37 /km"); empty without both. */
export function goalPaceHint(distanceKm: string, goalTime: string, raceName = ''): string {
  const entered = Number(distanceKm.trim());
  const named = entered > 0 ? null : raceDistanceFromName(raceName);
  const km = entered > 0 ? entered : named ?? 0;
  const parts = parseDurationText(goalTime);
  if (!(km > 0) || !parts) return '';
  const seconds = parts.hours * 3600 + parts.minutes * 60 + parts.seconds;
  if (!(seconds > 0)) return '';
  const pace = formatPace(seconds / km);
  return named ? t('Average pace {pace} · {km} km', { pace, km: String(named) }) : t('Average pace {pace}', { pace });
}

/** The distance a race name implies ("חצי מרתון טבריה", "Berlin Marathon", "10K Tel Aviv", "15 ק"מ"), in km; null when it names none. */
export function raceDistanceFromName(name: string): number | null {
  const text = name.trim();
  if (/חצי\s*מרתון|half[\s-]*marathon/i.test(text)) return 21.1;
  if (/מרתון|marathon/i.test(text)) return 42.2;
  const match = text.match(/(\d+(?:\.\d+)?)\s*(?:k(?![a-z])|km|ק["״']?מ)/i);
  const km = match ? Number(match[1]) : NaN;
  return km > 0 && km <= 1000 ? km : null;
}

export type HeartRateMark = { key: 'restingHr' | 'lthr' | 'maxHr'; bpm: number; percent: number };

/** Where the heart-rate values sit on a 40-220 bpm line, in order; values that are not whole numbers are skipped. */
export function heartRateMarks(values: { restingHr: string; lthr: string; maxHr: string }): { marks: HeartRateMark[]; ordered: boolean } {
  const low = 40;
  const high = 220;
  const marks: HeartRateMark[] = [];
  for (const key of ['restingHr', 'lthr', 'maxHr'] as const) {
    const bpm = Number(values[key].trim());
    if (!values[key].trim() || !Number.isInteger(bpm) || bpm <= 0) continue;
    marks.push({ key, bpm, percent: Math.min(100, Math.max(0, ((bpm - low) / (high - low)) * 100)) });
  }
  const ordered = marks.every((mark, index) => index === 0 || marks[index - 1].bpm < mark.bpm);
  return { marks, ordered };
}

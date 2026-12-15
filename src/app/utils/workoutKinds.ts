// Workout kind for the Workouts filter. The API has no workout type on runs, so the kind is read from
// the workout name (Hebrew or English keywords). Pure, no React.
import { tk } from '../i18n/i18n.ts';

export type WorkoutKind = 'intervals' | 'threshold' | 'long' | 'easy' | 'race' | 'other';

export const WORKOUT_KINDS: ReadonlyArray<{ value: WorkoutKind; label: string }> = [
  { value: 'intervals', label: tk('Intervals') },
  { value: 'threshold', label: tk('Threshold and tempo') },
  { value: 'long', label: tk('Long run') },
  { value: 'easy', label: tk('Easy run') },
  { value: 'race', label: tk('Race') },
  { value: 'other', label: tk('Other') },
];

const RACE = /מירוץ|תחרות|\brace\b/i;
const INTERVALS = /אינטרוול|חזרות|ספרינט|interval|repeats?|fartlek|פארטלק/i;
const THRESHOLD = /סף|טמפו|threshold|tempo|cruise/i;
const LONG = /ארוכה|ארוך|\blong\b/i;
const EASY = /קלה|התאוששות|שחרור|\beasy\b|recovery|\brecover\b/i;
const REPS = /\d+\s*[x×*]\s*\d/i;
// A workout code says its kind in its prefix, whatever the rest of the name looks like (full code or the athlete's short name).
const CODE_KINDS: Readonly<Record<string, WorkoutKind>> = {
  INTV: 'intervals', FRTK: 'intervals', REPS: 'intervals', HILL: 'intervals', STRD: 'intervals',
  TMPO: 'threshold', THRS: 'threshold', PROG: 'threshold',
  LONG: 'long', EASY: 'easy', RCVR: 'easy', RNWK: 'easy', RACE: 'race',
};

export function classifyWorkoutKind(title: string | null | undefined): WorkoutKind {
  const text = (title || '').trim();
  if (!text) return 'other';
  const coded = CODE_KINDS[/^([A-Z]{3,5})·/.exec(text)?.[1] ?? ''];
  if (coded) return coded;
  if (RACE.test(text)) return 'race';
  if (INTERVALS.test(text)) return 'intervals';
  if (THRESHOLD.test(text)) return 'threshold';
  if (LONG.test(text)) return 'long';
  if (EASY.test(text)) return 'easy';
  if (REPS.test(text)) return 'intervals';
  return 'other';
}

/** A key workout is a quality, long or race session; the list has no type, so the name decides. */
export function isKeyWorkoutTitle(title: string | null | undefined): boolean {
  const kind = classifyWorkoutKind(title);
  return kind === 'intervals' || kind === 'threshold' || kind === 'long' || kind === 'race';
}

/** A key workout as the coach marked it (the star); a server without the flag falls back to the name. */
export function isKeyWorkout(item: { title?: string | null; isKeySession?: boolean | null }): boolean {
  return typeof item.isKeySession === 'boolean' ? item.isKeySession : isKeyWorkoutTitle(item.title);
}

const KIND_VALUES = WORKOUT_KINDS.map((kind) => kind.value as string);

/** `?type=a,b` -> known kinds only, de-duplicated. */
export function parseWorkoutKinds(value: string | null | undefined): WorkoutKind[] {
  const seen = new Set<WorkoutKind>();
  (value || '').split(',').map((item) => item.trim().toLowerCase()).forEach((item) => {
    if (KIND_VALUES.includes(item)) seen.add(item as WorkoutKind);
  });
  return Array.from(seen);
}

export function matchesWorkoutKinds(title: string | null | undefined, kinds: readonly WorkoutKind[]): boolean {
  return kinds.length === 0 || kinds.includes(classifyWorkoutKind(title));
}

/** Seconds per km from distance and time; null without both. */
export function paceSecondsPerKm(distanceMeters: number | null | undefined, durationSeconds: number | null | undefined): number | null {
  if (!distanceMeters || !durationSeconds || distanceMeters <= 0 || durationSeconds <= 0) return null;
  return durationSeconds / (distanceMeters / 1000);
}

export type WorkoutSortKey = 'date' | 'name' | 'distance' | 'duration' | 'pace' | 'hr' | 'status';
export type WorkoutSort = { key: WorkoutSortKey; dir: 'asc' | 'desc' };

export const DEFAULT_WORKOUT_SORT: WorkoutSort = { key: 'date', dir: 'desc' };

/** Click on a header: same column flips the direction, a new column starts descending (date: newest first). */
export function nextWorkoutSort(current: WorkoutSort, key: WorkoutSortKey): WorkoutSort {
  if (current.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: key === 'name' || key === 'pace' ? 'asc' : 'desc' };
}

/** Sorts a copy; empty values always sink to the bottom. */
export function sortWorkoutRows<T>(rows: readonly T[], sort: WorkoutSort, read: (row: T, key: WorkoutSortKey) => number | string | null): T[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: read(row, sort.key) }))
    .sort((a, b) => {
      const aEmpty = a.value === null || a.value === '';
      const bEmpty = b.value === null || b.value === '';
      if (aEmpty || bEmpty) return aEmpty === bEmpty ? a.index - b.index : aEmpty ? 1 : -1;
      const cmp = typeof a.value === 'string' || typeof b.value === 'string'
        ? String(a.value).localeCompare(String(b.value))
        : (a.value as number) - (b.value as number);
      return cmp !== 0 ? cmp * sign : a.index - b.index;
    })
    .map((item) => item.row);
}

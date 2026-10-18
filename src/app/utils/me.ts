// Pure helpers of the "אני" (You) screen: the gender-based section title, the personal-best tiles,
// the derived training paces and the "what's new" marker. No React, so they run under `node --test`.
import type { AthleteTrainingProfileDto, Gender, MyProfileDto, PersonalRecordSetDto } from '../api/contracts';
import { t, tk } from '../i18n/i18n.ts';
import { formatPaceSeconds } from './athleteMetrics.ts';
import { formatProfileTime } from './profileTimeValidation.ts';
import { mapPaceTableForDisplay } from './trainingProfile.ts';

/** Anything but male / female (missing, null, "", unexpected text) is "unknown". */
export function normalizeGender(value: unknown): Gender {
  return value === 'male' || value === 'female' ? value : '';
}

/** The title of the runner section: personal, by gender. Unknown gender gets a neutral title. */
export function runnerSectionTitle(gender: unknown): string {
  const normalized = normalizeGender(gender);
  if (normalized === 'male') return t('Me, male runner');
  if (normalized === 'female') return t('Me, female runner');
  return t('Me and running');
}

/** "a, b and c" for a list of labels (a single label stays as is). */
export function joinLabels(labels: readonly string[]): string {
  const clean = labels.filter(Boolean);
  if (clean.length <= 1) return clean.join('');
  return t('{others} and {last}', { others: clean.slice(0, -1).join(', '), last: clean[clean.length - 1] });
}

export type PersonalBestKey = 'fiveKm' | 'tenKm' | 'halfMarathon' | 'marathon';

export const PERSONAL_BEST_KEYS: ReadonlyArray<{ key: PersonalBestKey; label: string }> = [
  { key: 'fiveKm', label: tk('5K') },
  { key: 'tenKm', label: tk('10K') },
  { key: 'halfMarathon', label: tk('Half marathon') },
  { key: 'marathon', label: tk('Marathon') },
];

/** "2026-03-14" -> "3.2026" (month and year, how a runner dates a personal best). Empty when malformed. */
export function formatMonthYear(value: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})/.exec(value ?? '');
  if (!match) return '';
  return `${Number(match[2])}.${match[1]}`;
}

export function formatRaceTime(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return '';
  return formatProfileTime(Math.round(seconds), seconds >= 3600 ? 'h:mm:ss' : 'mm:ss').replace(/^0(\d:)/, '$1');
}

export type PersonalBestTile = {
  key: PersonalBestKey;
  label: string;
  /** "21:40", or '' when no time is set. */
  time: string;
  /** "3.2026", or '' without a date. */
  date: string;
  /** 'pending' = waiting for the coach, 'rejected' = saved but not counted, '' = confirmed. */
  status: '' | 'pending' | 'rejected';
};

/** One tile per race distance, in distance order. A record's own time wins over the legacy best. */
export function buildPersonalBestTiles(
  records: PersonalRecordSetDto | null | undefined,
  bests: MyProfileDto['personalBests'] | null | undefined,
): PersonalBestTile[] {
  return PERSONAL_BEST_KEYS.map(({ key, label }) => {
    const record = records?.[key];
    const seconds = record?.timeSeconds ?? bests?.[key] ?? null;
    const status = record?.approvalStatus === 'pending' || record?.approvalStatus === 'rejected' ? record.approvalStatus : '';
    return { key, label: t(label), time: formatRaceTime(seconds), date: formatMonthYear(record?.date), status };
  });
}

/** "04:03-04:11/km" -> "4:03–4:11": the unit is shown once next to the threshold pace, and minutes carry no leading zero. */
export function compactPace(text: string | null | undefined): string {
  return (text ?? '')
    .replace(/\s*\/\s*(?:km|ק"מ|ק״מ)\s*$/i, '')
    .replace(/(^|[^\d])0(\d:)/g, '$1$2')
    .replace(/(\d)\s*-\s*(\d)/, '$1–$2')
    .trim();
}

export type DerivedPaces = {
  /** Threshold pace "4:12", or '' when unknown. The profile value wins; otherwise the T row of the table. */
  threshold: string;
  easy: string;
  medium: string;
  fast: string;
};

/** Easy = E, Medium = M, Fast = T of the Daniels table (the threshold pace decision). */
export function deriveTrainingPaces(
  thresholdPaceSeconds: number | null | undefined,
  training: AthleteTrainingProfileDto | null | undefined,
): DerivedPaces {
  const rows = mapPaceTableForDisplay(training);
  const pace = (code: string) => compactPace(rows.find((row) => row.code.toUpperCase() === code)?.pace);
  const fast = pace('T');
  return {
    threshold: thresholdPaceSeconds && thresholdPaceSeconds > 0 ? formatPaceSeconds(thresholdPaceSeconds) : fast,
    easy: pace('E'),
    medium: pace('M'),
    fast,
  };
}

export function hasDerivedPaces(paces: DerivedPaces): boolean {
  return Boolean(paces.easy || paces.medium || paces.fast);
}

// ---- "What's new and guide": a marker that is shown until the person opens it once. ----

/** Bump when the guide content changes in a way people should notice. */
export const WHATS_NEW_VERSION = '2026-10-redesign';
const WHATS_NEW_KEY = 'app.whatsNew.seen';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function hasUnseenWhatsNew(storage: StorageLike | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(WHATS_NEW_KEY) !== WHATS_NEW_VERSION;
  } catch {
    return true;
  }
}

export function markWhatsNewSeen(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(WHATS_NEW_KEY, WHATS_NEW_VERSION);
  } catch {
    // Private mode or blocked storage: the marker simply stays.
  }
}

// ---- The one-time gender question for a new athlete. ----

const GENDER_ASKED_PREFIX = 'app.genderAsked.';

/** The question is asked once per person, only when the server supports the field and has no answer. */
export function shouldAskGender(profile: Pick<MyProfileDto, 'role'> & { gender?: unknown } | null | undefined, storage: StorageLike | null = defaultStorage(), userKey = ''): boolean {
  if (!profile || (profile.role || '').trim().toLowerCase() !== 'athlete') return false;
  // An older backend does not return the field at all: asking would lose the answer.
  if (!('gender' in profile)) return false;
  if (normalizeGender(profile.gender)) return false;
  return !wasGenderAsked(userKey, storage);
}

/** True once the person answered or skipped on this device (also when storage is unavailable: never nag). */
export function wasGenderAsked(userKey: string, storage: StorageLike | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(`${GENDER_ASKED_PREFIX}${userKey}`) === '1';
  } catch {
    return true;
  }
}

export function markGenderAsked(userKey: string, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(`${GENDER_ASKED_PREFIX}${userKey}`, '1');
  } catch {
    // Ignored: worst case the question is asked once more.
  }
}

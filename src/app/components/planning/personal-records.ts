import type { Athlete } from '../../api/planning-contracts';

export type PersonalRecordRow = {
  key: 'fiveKm' | 'tenKm' | 'halfMarathon' | 'marathon';
  /** i18n source key of the race distance. */
  label: string;
  timeSeconds: number;
  /** yyyy-MM-dd or empty when the coach never entered a date. */
  date: string;
};

const DISTANCES: ReadonlyArray<{ key: PersonalRecordRow['key']; label: string }> = [
  { key: 'fiveKm', label: '5K' },
  { key: 'tenKm', label: '10K' },
  { key: 'halfMarathon', label: 'Half Marathon' },
  { key: 'marathon', label: 'Marathon' },
];

/**
 * The records the athlete profile stores (personalRecords with a date, personalBests as the bare time).
 * Only distances that have a real positive time are returned; nothing is invented.
 */
export function buildPersonalRecordRows(
  athlete: Pick<Athlete, 'personalRecords' | 'personalBests'> | null | undefined,
): PersonalRecordRow[] {
  if (!athlete) return [];
  const rows: PersonalRecordRow[] = [];
  for (const { key, label } of DISTANCES) {
    const entry = athlete.personalRecords?.[key];
    const seconds = entry?.timeSeconds ?? athlete.personalBests?.[key] ?? null;
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) continue;
    rows.push({ key, label, timeSeconds: seconds, date: entry?.date?.trim() || '' });
  }
  return rows;
}

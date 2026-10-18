import type { Athlete } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatPace } from '../../../utils/formatters';
import { GlassCard, KeyValueRow } from '../../glass';

/** Gender wording for the coach (optional field of the athlete record). */
export function describeAthleteGender(gender: string | null | undefined): string | null {
  const value = (gender ?? '').trim().toLowerCase();
  if (value === 'male') return t('Man');
  if (value === 'female') return t('Woman');
  return null;
}

/** The numbers every training pace is derived from: the threshold pace, the maximum heart rate, and the optional gender. */
export function AthleteBasicsCard({ athlete }: { athlete: Athlete }) {
  const gender = describeAthleteGender(athlete.gender);
  return (
    <GlassCard as="section" aria-labelledby="athlete-basics" className="flex min-w-0 flex-col gap-3">
      <h2 className="g-label m-0" id="athlete-basics">{t('Training basis')}</h2>
      <div className="flex min-w-0 flex-col gap-2">
        <KeyValueRow label={t('Threshold pace')} value={<span className="g-num" dir="ltr">{athlete.base10kPaceSeconds ? formatPace(athlete.base10kPaceSeconds) : t('Not set')}</span>} />
        <KeyValueRow label={t('Max HR')} value={<span className="g-num" dir="ltr">{athlete.maxHr ? `${athlete.maxHr} ${t('bpm (short)')}` : t('Not set')}</span>} />
        {gender ? <KeyValueRow label={t('Gender')} value={gender} /> : null}
      </div>
    </GlassCard>
  );
}

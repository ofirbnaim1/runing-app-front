import { Trophy } from 'lucide-react';
import type { Athlete } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatAppDate, formatDuration } from '../../utils/formatters.ts';
import { GlassCard } from '../glass';
import { buildPersonalRecordRows } from './personal-records';

/** Coach view: the athlete's race records (distance, time, date), in the top row of the athlete card. */
export function PersonalRecordsCard({ athlete }: { athlete: Athlete }) {
  const rows = buildPersonalRecordRows(athlete);
  return (
    <GlassCard as="section" aria-label={t('Personal bests')} className="flex h-full min-w-0 flex-col gap-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h2 className="g-label m-0">{t('Personal bests')}</h2>
        <Trophy className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
      </div>
      {rows.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No personal bests recorded yet.')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y divide-g-hair-soft p-0">
          {rows.map((row) => (
            <li key={row.key} className="flex min-w-0 items-baseline justify-between gap-3 py-1.5" data-pr-row={row.key}>
              <span className="g-small g-sub min-w-0">{t(row.label)}</span>
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="g-num text-base font-semibold text-g-text" dir="ltr">{formatDuration(row.timeSeconds)}</span>
                {row.date ? <span className="g-small g-muted g-num" dir="ltr">{formatAppDate(row.date)}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}

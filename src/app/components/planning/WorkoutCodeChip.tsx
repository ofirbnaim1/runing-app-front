import { ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { formatAppDate } from '../../utils/formatters';

/**
 * The short workout code (`INT · 6×800 · 5K`) as a compact chip. The code is a fixed LTR token, so it is
 * isolated from the surrounding Hebrew text. Renders nothing for an empty code.
 */
export function WorkoutCodeChip({ code, className }: { code?: string | null; className?: string }) {
  const value = (code ?? '').trim();
  if (!value) return null;
  return (
    <span
      className={cn('g-badge g-badge-plain g-num max-w-full shrink-0 truncate', className)}
      data-testid="workout-code-chip"
      title={t('Workout code')}
    >
      <bdi dir="ltr">{value}</bdi>
    </span>
  );
}

/** Marks an assignment the coach edited for one athlete (the library workout is unchanged). */
export function CustomizedBadge({ className }: { className?: string }) {
  return (
    <ToneBadge tone="partial" plain className={className} title={t("Edited for this athlete; the library workout is unchanged")}>
      {t('Customized')}
    </ToneBadge>
  );
}

/** Marks a workout whose targets were recalculated after the coach approved a new profile value. */
export function TargetsRefreshedBadge({ refreshedAt, className }: { refreshedAt?: string | null; className?: string }) {
  if (!refreshedAt) return null;
  return (
    <ToneBadge tone="planned" plain className={className} title={t('Paces and heart rate were recalculated from the profile on {date}', { date: formatAppDate(refreshedAt) })}>
      {t('Updated from the profile')}
    </ToneBadge>
  );
}

import { ToneBadge } from '../glass';
import { cn } from '../ui/utils';
import { breakAtJoints } from '../brand/FitOneLine';
import { t } from '../../i18n/i18n.ts';
import { formatAppDate } from '../../utils/formatters';
import { currentCodeForm } from './workout-code';
import { RACE_TAG_LABELS, describeWorkoutCode, raceTagOfCode } from './workout-code-reading';

/**
 * The short workout code (`INT · 6×800 · 5K`) as a compact chip. The code is a fixed LTR token, so it is
 * isolated from the surrounding Hebrew text. Renders nothing for an empty code.
 */
export function WorkoutCodeChip({ code, className, wrap = false }: { code?: string | null; className?: string; wrap?: boolean }) {
  const value = currentCodeForm(code);
  if (!value) return null;
  return (
    <span
      // `wrap`: the whole code, broken at its joints, where it is the only place the full code is shown (the workout
      // page, under the athlete's short name). One line, the chip cut the start of a long code on a phone.
      className={cn('g-badge g-badge-plain g-num max-w-full', wrap ? 'h-auto min-w-0 whitespace-normal py-1 text-start leading-snug' : 'shrink-0 truncate', className)}
      data-testid="workout-code-chip"
      title={t('Workout code')}
    >
      <bdi dir="ltr">{wrap ? breakAtJoints(value) : value}</bdi>
    </span>
  );
}

/** The race a code is aimed at (@10K, @15K, @HM, @M) as a colored tag. Renders nothing otherwise. */
export function RaceTag({ code, className }: { code?: string | null; className?: string }) {
  const tag = raceTagOfCode(code);
  if (!tag) return null;
  return (
    <span className={cn('g-badge g-race-tag g-num shrink-0', className)} data-race={tag} data-testid="race-tag" title={t('Race')}>
      <bdi>{t(RACE_TAG_LABELS[tag])}</bdi>
    </span>
  );
}

/** The code read as a short Hebrew line ("5 × 2 ק"מ בקצב 10K"). Renders nothing for a code the reader does not know. */
export function CodeReadingLine({ code, workoutType, className }: { code?: string | null; workoutType?: string | null; className?: string }) {
  const line = describeWorkoutCode(code, workoutType);
  if (!line) return null;
  return <p className={cn('g-small g-sub m-0 min-w-0 truncate', className)} data-testid="code-reading">{line}</p>;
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

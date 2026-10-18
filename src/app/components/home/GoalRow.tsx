import { ChevronLeft, Flag } from 'lucide-react';
import { Link } from 'react-router';
import { formatAppDate } from '../../utils/formatters';
import type { GoalCountdown } from '../../utils/homeGoal';
import { GlassCard } from '../glass';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import type { GoalRecordsGoal } from './GoalRecordsRow';

type GoalRowProps = {
  goal: GoalRecordsGoal;
  /** Whole days to the goal day, worked out once per render. */
  countdown: GoalCountdown;
  /** Where the goal is edited. */
  to?: string;
  className?: string;
};

/**
 * One goal row: "Half marathon TLV · 46 days to go". The row opens the profile where goals are set;
 * with no goal it invites setting one. Personal bests live in "Me", not on Home.
 */
export function GoalRow({ goal, countdown, to = '/profile', className }: GoalRowProps) {
  const hasGoal = Boolean(goal.name || goal.date);
  const summary = hasGoal ? [goal.name || t('Untitled goal'), countdown.text].filter(Boolean).join(' · ') : t('Set a goal');
  const details = hasGoal ? [goal.date ? formatAppDate(goal.date) : '', goal.targetTime ? `${t('Target:')} ${goal.targetTime}` : ''].filter(Boolean).join(' · ') : '';
  return (
    <GlassCard as="section" padding="sm" aria-label={t('Goal')} className={cn(className)} data-testid="home-goal-row">
      <Link to={to} className="flex min-h-[44px] min-w-0 items-center gap-3 text-inherit no-underline">
        <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(147,164,255,0.14)', color: 'var(--g-planned)' }}>
          <Flag className="h-4 w-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="g-label">{t('Goal')}</span>
          <span className="t-body break-words font-semibold">{summary}</span>
          {details ? <span className="t-small g-muted"><bdi>{details}</bdi></span> : null}
        </span>
        <ChevronLeft aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted ltr:rotate-180" />
      </Link>
    </GlassCard>
  );
}

import { ChevronDown, Trophy } from 'lucide-react';
import { Link } from 'react-router';
import { formatAppDate } from '../../utils/formatters';
import { summarizeGoalRow, type GoalCountdown } from '../../utils/homeGoal';
import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';

export type GoalRecordsGoal = {
  name: string;
  date: string;
  targetTime: string;
};

export type PersonalBestRow = {
  label: string;
  /** Formatted time, or '—' when not set. */
  value: string;
};

type GoalRecordsRowProps = {
  goal: GoalRecordsGoal;
  /** Whole days to the goal day, worked out once per render (nothing ticks). */
  countdown: GoalCountdown;
  personalBests: PersonalBestRow[];
  /** Value class for the personal-best times (Home's non-hero metric typography). */
  valueClassName: string;
};

/**
 * The collapsed "Goal & records" row at the bottom of Home: the race and the days left in the
 * summary, the goal details and personal bests when opened. Native <details>, so it works with the
 * keyboard and screen readers without extra state.
 */
export function GoalRecordsRow({ goal, countdown, personalBests, valueClassName }: GoalRecordsRowProps) {
  const setBests = personalBests.filter((row) => row.value !== '—');
  const hasGoal = Boolean(goal.name || goal.date || goal.targetTime);
  const summary = summarizeGoalRow({ goalName: goal.name, countdown, personalBestCount: setBests.length });

  return (
    <GlassCard as="section" padding="sm" aria-label={t('Goal and records')} data-testid="goal-records-row">
      <details className="group min-w-0">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 flex-col">
            <span className="g-label">{t('Goal & records')}</span>
            <span className="g-small g-sub truncate">{summary}</span>
          </span>
          <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-g-muted transition-transform group-open:rotate-180" />
        </summary>

        <div className="mt-3 grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="g-label m-0">{t('Next goal')}</h3>
            {hasGoal ? (
              <>
                <p className="g-h3 m-0 break-words">{goal.name || t('Untitled goal')}</p>
                {goal.targetTime ? <p className="g-small g-sub m-0">{t('Target:')} <span dir="ltr" className="g-num">{goal.targetTime}</span></p> : null}
                {goal.date ? <p className="g-small g-muted m-0">{t('Date:')} <bdi>{formatAppDate(goal.date)}</bdi></p> : null}
                {countdown.text ? <p className="g-small g-num m-0 text-g-accent">{countdown.text}</p> : null}
              </>
            ) : (
              <>
                <p className="g-small g-sub m-0">{t('Set your next goal in Profile.')}</p>
                <Link to="/profile" className="g-link inline-flex min-h-[44px] items-center self-start text-sm">{t('Open Profile')}</Link>
              </>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="g-label m-0 inline-flex items-center gap-1.5">
              {t('Personal bests')}
              <Trophy aria-hidden="true" className="h-3.5 w-3.5 text-partial" />
            </h3>
            {setBests.length > 0 ? (
              <div className="flex flex-col">
                {personalBests.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-4 border-b border-[var(--g-hair-soft)] py-2 last:border-0">
                    <p className="g-small g-sub m-0">{t(row.label)}</p>
                    <p dir="ltr" className={`m-0 shrink-0 ${valueClassName}`}>{row.value}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="g-small g-sub m-0">{t('No personal bests set yet.')}</p>
            )}
          </div>
        </div>
      </details>
    </GlassCard>
  );
}

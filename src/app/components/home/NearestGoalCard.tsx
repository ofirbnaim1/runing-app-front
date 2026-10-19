import { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { fetchMyGoals, type GoalItemDto } from '../../api/goals';
import { t } from '../../i18n/i18n.ts';
import { formatAppDate } from '../../utils/formatters';
import {
  formatGoalDistance,
  goalCountdownParts,
  goalPriorityHint,
  goalPriorityTone,
  goalTargetPace,
  normalizeGoalPriority,
  pickNearestGoal,
} from '../../utils/goalsTimeline.ts';
import { CardHeaderAction, GlassCard, ToneBadge } from '../glass';
import { cn } from '../ui/utils';

/**
 * Home: the nearest goal still ahead with a countdown (days up to three weeks, then weeks). Only one goal,
 * even when there are several; nothing at all while loading, without goals, or when goals are unavailable.
 */
export function NearestGoalCard({ className }: { className?: string }) {
  const [goal, setGoal] = useState<GoalItemDto | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMyGoals()
      .then((data) => { if (!cancelled) setGoal(pickNearestGoal(data.items ?? [])); })
      .catch(() => { if (!cancelled) setGoal(null); });
    return () => { cancelled = true; };
  }, []);

  if (!goal) return null;
  const priority = normalizeGoalPriority(goal.priority);
  const countdown = goalCountdownParts(goal.daysUntil);
  const facts = [formatAppDate(goal.date), formatGoalDistance(goal.distanceKm)].filter(Boolean).join(' · ');
  const pace = goalTargetPace(goal);

  return (
    <GlassCard as="section" padding="md" aria-labelledby="nearest-goal-title" className={cn('g-goal-card flex min-w-0 flex-col gap-3', className)} data-testid="home-nearest-goal">
      <div className="flex min-w-0 items-center gap-2">
        <Flag className="h-4 w-4 shrink-0 text-[var(--g-t-race)]" aria-hidden="true" />
        <h2 id="nearest-goal-title" className="g-label m-0">{t('The nearest goal')}</h2>
        <ToneBadge tone={goalPriorityTone(priority)} title={goalPriorityHint(priority)}>{priority}</ToneBadge>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="m-0 break-words text-[19px] font-bold leading-tight text-g-text">{goal.name}</p>
          {facts ? <p className="m-0 text-[15px] text-g-text-2 g-num">{facts}</p> : null}
          {goal.targetTime ? (
            <p className="m-0 text-[15px] text-g-text-2">
              {t('Target {time}', { time: goal.targetTime })}
              {pace ? <span className="g-muted"> · <span className="g-num">{pace}</span></span> : null}
            </p>
          ) : null}
          {goal.status === 'suggested' ? <p className="m-0 text-[14px] g-muted">{t('waiting for the coach to confirm')}</p> : null}
        </div>
        <div className="g-goal-count" data-today={countdown.today ? 'true' : undefined} aria-label={countdown.today ? countdown.value : `${countdown.value} ${countdown.unit}`}>
          <b className="g-num" aria-hidden="true">{countdown.value}</b>
          {countdown.unit ? <span aria-hidden="true">{countdown.unit}</span> : null}
        </div>
      </div>
      <div className="-mb-2 flex justify-end">
        <CardHeaderAction to="/me" data-testid="home-nearest-goal-all">{t('All goals')}</CardHeaderAction>
      </div>
    </GlassCard>
  );
}

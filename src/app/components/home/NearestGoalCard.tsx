import { useEffect, useState, type CSSProperties } from 'react';
import { Flag } from 'lucide-react';
import { Link } from 'react-router';
import { fetchMyGoals, type GoalItemDto } from '../../api/goals';
import { t } from '../../i18n/i18n.ts';
import {
  describeGoalFacts,
  goalHorizon,
  goalPriorityHint,
  goalPriorityTone,
  normalizeGoalPriority,
  goalSpanDays,
  pickNearestGoal,
} from '../../utils/goalsTimeline.ts';
import { CardChevron, GlassCard, ToneBadge } from '../glass';
import { cn } from '../ui/utils';

/**
 * Home: the nearest goal still ahead as a horizon line, from the day it was set (start side) to the race
 * flag (end side). The weekly ticks stay put and today's dot moves toward the flag; the last week is a
 * fixed zone by the flag with a tick per day. Under it the facts: date · distance ·
 * target. The whole card opens the goals. Only one goal, even when there are several; nothing at all
 * while loading, without goals, or when goals are unavailable.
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
  const horizon = goalHorizon(goal.daysUntil, goalSpanDays(goal));
  const facts = describeGoalFacts(goal);

  return (
    <GlassCard as="section" padding="none" aria-labelledby="nearest-goal-title" className={cn('g-milky g-goal-card', className)} data-testid="home-nearest-goal">
      <Link to="/me" className="g-stretch" aria-label={t('Open goals: {name}', { name: goal.name })} data-testid="home-nearest-goal-all" />
      <div className="g-stretch-body flex min-w-0 flex-col gap-2">
        <h2 id="nearest-goal-title" className="sr-only">{t('The nearest goal')}</h2>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <p className="g-goal-name">
            <span dir="auto">{goal.name}</span>
            <ToneBadge tone={goalPriorityTone(priority)}>{priority}</ToneBadge>
            <span className="g-small g-muted ms-2 font-normal" data-testid="home-nearest-goal-priority-hint">{goalPriorityHint(priority)}</span>
          </p>
          <span className="flex shrink-0 items-center gap-2">
            <span className="g-goal-when g-num" data-testid="home-nearest-goal-when">{horizon.text}</span>
            <CardChevron />
          </span>
        </div>
        <div
          className="g-horizon"
          data-today={horizon.today ? 'true' : undefined}
          data-days={horizon.days ? 'true' : undefined}
          style={{ '--p': horizon.progress.toFixed(4) } as CSSProperties}
          aria-hidden="true"
          data-testid="home-nearest-goal-line"
        >
          <span className="g-horizon-rail" />
          <span className="g-horizon-done" />
          {horizon.ticks.map((tick) => (
            <i
              key={tick.at}
              className="g-horizon-tick"
              data-passed={tick.passed ? 'true' : undefined}
              style={{ '--t': tick.at.toFixed(4) } as CSSProperties}
            />
          ))}
          <span className="g-horizon-me" />
          <span className="g-horizon-flag"><Flag className="h-[17px] w-[17px]" /></span>
        </div>
        {facts.length > 0 ? (
          <p className="g-goal-facts" data-testid="home-nearest-goal-facts">
            {facts.map((fact, index) => (
              <span key={index}>{index > 0 ? <span className="g-muted" aria-hidden="true"> · </span> : null}<bdi>{fact}</bdi></span>
            ))}
          </p>
        ) : null}
        {goal.status === 'suggested' ? <p className="m-0 t-small g-muted">{t('waiting for the coach to confirm')}</p> : null}
      </div>
    </GlassCard>
  );
}

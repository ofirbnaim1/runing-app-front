import { Target } from 'lucide-react';
import type { Athlete } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { buildAthleteGoalSummary, localTodayDateOnly } from './athlete-goal';

export function AthleteGoalSummary({ athlete }: { athlete: Athlete }) {
  // The nearest goal from the goals timeline (calendar races + the profile goal), as on the athletes table.
  const goal = athlete.nearestGoal;
  const summary = buildAthleteGoalSummary(
    { goalName: goal?.name, goalDate: goal?.date, goalTargetTime: goal?.targetTime },
    localTodayDateOnly(),
  );

  return (
    <section className="g-glass g-card g-pad-md flex h-full min-w-0 flex-col gap-3" aria-label={t('Athlete goal')}>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="g-label">{t('Goal')}</span>
        <Target className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
      </div>
      {!summary.configured ? (
        <p className="g-small g-muted m-0">{summary.countdownLabel}</p>
      ) : (
        <div className="grid min-w-0 gap-1.5 sm:grid-cols-1">
          <p className="g-h2 m-0 min-w-0 break-words">{summary.name}</p>
          {summary.dateLabel || summary.targetTime ? (
            <p className="g-small g-sub m-0 break-words">
              {[summary.dateLabel, summary.targetTime ? t('target {time}', { time: summary.targetTime }) : ''].filter(Boolean).join(' · ')}
            </p>
          ) : null}
          <p className="g-small m-0 text-g-accent">{summary.countdownLabel}</p>
        </div>
      )}
    </section>
  );
}

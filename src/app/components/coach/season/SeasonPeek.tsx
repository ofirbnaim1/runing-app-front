import { useEffect, useState } from 'react';
import { getSeasonPlan } from '../../../api/coach';
import type { SeasonPlanContextResponse } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { arcBars, blockText, isLadder, phaseLabel, seasonPosition } from '../../../utils/seasonPlan.ts';
import { PlannedVsDonePeek } from '../athlete-view/PlannedVsDoneCard';
import { SeasonArc, STATUS_KEYS } from './SeasonArc';
import { goalLine, raceLine } from './SeasonGoalLine';

/**
 * The peek's chart: where the athlete stands on the way to the goal, as on the athlete page's season card — the
 * goal and the days to it, this week of the season, and the approved arc with this week marked. With no approved
 * plan (or a season already over) it keeps the 13 weeks of planned against done.
 */
export function SeasonPeek({ athleteId }: { athleteId: string }) {
  const [context, setContext] = useState<SeasonPlanContextResponse | null | 'failed'>(null);

  useEffect(() => {
    let live = true;
    setContext(null);
    getSeasonPlan(athleteId)
      .then((loaded) => { if (live) setContext(loaded); })
      .catch(() => { if (live) setContext('failed'); });
    return () => { live = false; };
  }, [athleteId]);

  if (context === null) {
    return <section className="g-peek-trend" aria-busy="true" data-testid="peek-season-loading"><div className="g-peek-bars" aria-hidden="true" /></section>;
  }
  const plan = context !== 'failed' && context.plan?.status === 'approved' ? context.plan : null;
  const position = plan && context !== 'failed' ? seasonPosition(plan, context.today) : null;
  if (!plan || !position || position.state === 'after' || context === 'failed') return <PlannedVsDonePeek athleteId={athleteId} />;

  const { week } = position;
  const { progress, races } = context;
  const daysUntil = races.find((race) => race.goalId === plan.raceGoalId)?.daysUntil ?? null;
  const judged = arcBars(plan, progress).some((bar) => bar.status);
  return (
    <section className="g-peek-trend min-w-0" aria-label={t('Season plan')} data-testid="peek-season">
      <div data-testid="peek-season-goal">
        {isLadder(plan) ? goalLine(plan) : plan.noRace ? <p className="g-small g-muted m-0 min-w-0 break-words">{blockText(plan)}</p> : raceLine(plan.raceName, plan.raceDistanceKm, daysUntil)}
      </div>
      <p className="g-small m-0" data-testid="peek-season-week">
        {position.state === 'before'
          ? t('Starts on {date}', { date: formatMonthDay(week.weekStart) })
          : t('Week {week} of {total} · {phase}', { week: week.number, total: plan.weeks.length, phase: phaseLabel(week.phase) })}
      </p>
      <SeasonArc plan={plan} progress={progress} current={position.state === 'during' ? week.number : undefined} compact />
      {/* Every coloured bar has its legend: the block colours, and the goal colours once weeks were judged. */}
      <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1" data-testid="peek-season-legend">
        {plan.blocks.filter((block) => block.weeks > 0).map((block) => (
          <span key={block.phase} className="g-season-key" data-phase={block.phase}>{phaseLabel(block.phase)}</span>
        ))}
        {judged ? STATUS_KEYS.map(([status, label]) => (
          <span key={status} className="g-season-key-status g-small g-muted inline-flex items-center gap-1.5">
            <span className="g-season-dot" data-status={status} />{label()}
          </span>
        )) : null}
      </div>
    </section>
  );
}

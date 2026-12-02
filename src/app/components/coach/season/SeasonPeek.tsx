import { useEffect, useState } from 'react';
import { getSeasonPlan } from '../../../api/coach';
import type { SeasonPlanContextResponse } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { arcBars, isLadder, phaseLabel, seasonPosition } from '../../../utils/seasonPlan.ts';
import { PlannedVsDonePeek } from '../athlete-view/PlannedVsDoneCard';
import { SeasonArc, STATUS_KEYS } from './SeasonArc';

/**
 * The peek's chart: where the athlete stands on the way to the goal — the approved season arc, this week marked,
 * from the first week to the race date. With no approved plan (or a season already over) it keeps the 13 weeks of
 * planned against done.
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
  const { progress } = context;
  const judged = arcBars(plan, progress).some((bar) => bar.status);
  return (
    <section className="g-peek-trend" aria-label={t('Season plan')} data-testid="peek-season">
      <div className="g-peek-trend-head g-small g-sub flex min-w-0 items-center justify-between gap-3">
        <span className="min-w-0 text-g-text">{t('Season plan')}</span>
        <span className="g-num min-w-0 text-end" data-testid="peek-season-week">
          {position.state === 'before'
            ? t('Starts on {date}', { date: formatMonthDay(week.weekStart) })
            : t('Week {week} of {total} · {phase}', { week: week.number, total: plan.weeks.length, phase: phaseLabel(week.phase) })}
        </span>
      </div>
      <SeasonArc plan={plan} progress={progress} current={position.state === 'during' ? week.number : undefined} compact />
      <div className="g-peek-trend-axis flex justify-between t-caption g-muted" aria-hidden="true">
        <span>{formatMonthDay(plan.weeks[0].weekStart)}</span>
        <span>{plan.noRace || isLadder(plan) ? formatMonthDay(plan.raceDate) : `${t('Race day')} · ${formatMonthDay(plan.raceDate)}`}</span>
      </div>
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

import type { SeasonPlan } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { arcBars, phaseLabel } from '../../../utils/seasonPlan.ts';

/** The season at a glance: one bar a week, in time order, coloured by block. `current` marks this week. */
export function SeasonArc({ plan, current, compact = false }: { plan: SeasonPlan; current?: number; compact?: boolean }) {
  const bars = arcBars(plan);
  const phases = plan.blocks.filter((block) => block.weeks > 0);
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2" aria-label={t('Season arc')} data-testid="season-arc">
      <div className="g-season-arc" data-compact={compact ? 'true' : undefined}>
        {bars.map((bar) => (
          <span
            key={bar.number}
            className="g-season-bar"
            data-phase={bar.phase}
            data-pending={bar.pending ? 'true' : undefined}
            data-race={bar.race ? 'true' : undefined}
            data-current={bar.number === current ? 'true' : undefined}
            style={{ height: `${Math.round(bar.height * 100)}%` }}
            title={t('Week {number}', { number: bar.number })}
          />
        ))}
      </div>
      {compact ? null : (
        <figcaption className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {phases.map((block) => (
            <span key={block.phase} className="g-season-key" data-phase={block.phase}>
              {phaseLabel(block.phase)} <bdi dir="ltr" className="g-num">{block.weeks}</bdi>
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}

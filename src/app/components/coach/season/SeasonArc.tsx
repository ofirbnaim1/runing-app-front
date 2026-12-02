import { Fragment } from 'react';
import type { SeasonPlan, SeasonProgress } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { arcBars, firstNonStopWeek, phaseLabel } from '../../../utils/seasonPlan.ts';

export const STATUS_KEYS = [
  ['met', () => t('Goals met')],
  ['one_missing', () => t('One goal missing')],
  ['off_track', () => t('Two goals or more missing')],
] as const;

type SeasonArcProps = { plan: SeasonPlan; progress?: SeasonProgress | null; current?: number; compact?: boolean };

/**
 * The season at a glance: one bar a week, in time order, coloured by block. `current` marks this week.
 * A bar keeps its planned height and fills from the bottom with what was run, in the colour of its goals.
 */
export function SeasonArc({ plan, progress, current, compact = false }: SeasonArcProps) {
  const bars = arcBars(plan, progress);
  const judged = bars.some((bar) => bar.status);
  const phases = plan.blocks.filter((block) => block.weeks > 0);
  const nonStop = firstNonStopWeek(plan);
  return (
    <figure className="m-0 flex min-w-0 flex-col gap-2" aria-label={t('Season arc')} data-testid="season-arc">
      <div className="g-season-arc" data-compact={compact ? 'true' : undefined}>
        {bars.map((bar) => (
          <Fragment key={bar.number}>
          {bar.number === nonStop ? <span className="g-season-mark" aria-hidden="true" data-testid="season-nonstop-mark" /> : null}
          <span
            className="g-season-bar"
            data-phase={bar.phase}
            data-pending={bar.pending ? 'true' : undefined}
            data-race={bar.race ? 'true' : undefined}
            data-current={bar.number === current ? 'true' : undefined}
            data-started={bar.fill != null ? 'true' : undefined}
            style={{ height: `${Math.round(bar.height * 100)}%` }}
            title={bar.donePercent != null
              ? t('Week {number} · {percent}% done', { number: bar.number, percent: bar.donePercent })
              : t('Week {number}', { number: bar.number })}
          >
            {bar.fill != null ? (
              <span className="g-season-fill" data-status={bar.status ?? undefined} style={{ height: `${Math.round(bar.fill * 100)}%` }} />
            ) : null}
          </span>
          </Fragment>
        ))}
      </div>
      {compact ? null : (
        <figcaption className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
          {phases.map((block) => (
            <span key={block.phase} className="g-season-key" data-phase={block.phase}>
              {phaseLabel(block.phase)} <bdi dir="ltr" className="g-num">{block.weeks}</bdi>
            </span>
          ))}
          {nonStop ? <span className="g-season-key-mark">{t('Non-stop from here')}</span> : null}
          {judged ? STATUS_KEYS.map(([status, label]) => (
            <span key={status} className="g-season-key-status g-small g-muted inline-flex items-center gap-1.5">
              <span className="g-season-dot" data-status={status} />{label()}
            </span>
          )) : null}
        </figcaption>
      )}
    </figure>
  );
}

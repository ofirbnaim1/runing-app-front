import { Link } from 'react-router';
import type { DashboardMileagePointDto } from '../../api/contracts';
import { formatDuration } from '../../utils/formatters';
import type { ThisWeekRing, WeekChangeItem } from '../../utils/homeWeek';
import { ADHERENCE_HINT, EXECUTION_HINT, type PlanScores } from '../../utils/planScores';
import { GlassCard, Ring } from '../glass';
import { PLAN_SCORE_TEXT_CLASS } from '../PlanScores';
import { cn } from '../ui/utils';
import { WeeklyMileageChart } from './WeeklyMileageChart';
import { t, tn } from '../../i18n/i18n.ts';

type ThisWeekCardProps = {
  ring: ThisWeekRing;
  /** Done (adherence) and On target (execution), from the plan-score helpers. */
  scores: PlanScores;
  /** Planned workouts in the week, cancelled left out. */
  plannedTotal: number;
  /** "1 missed · 2 to come"; '' when there is nothing to add. */
  countsText: string;
  totalRuns: number;
  totalTimeSeconds: number;
  /** Daily distance, this week and last week's same weekday. */
  mileage: DashboardMileagePointDto[];
  changeItems: WeekChangeItem[];
  rangeLabel: string;
};

/**
 * Home's one "This week" card: km against the weekly target, "3 of 5 done · 92% on target", and
 * seven day bars with last week behind them. It replaces the separate target, totals and plan cards
 * that repeated the same weekly volume.
 */
export function ThisWeekCard({ ring, scores, plannedTotal, countsText, totalRuns, totalTimeSeconds, mileage, changeItems, rangeLabel }: ThisWeekCardProps) {
  const { adherence, execution } = scores;
  const runsText = `${tn(totalRuns, '{count} run', '{count} runs')}${totalTimeSeconds > 0 ? ` · ${formatDuration(totalTimeSeconds)}` : ''}`;

  return (
    <GlassCard as="section" aria-labelledby="this-week-heading" className="flex min-w-0 flex-col gap-4" data-testid="this-week-card">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h2 id="this-week-heading" className="g-label m-0">{t('This week')}</h2>
        <Link to="/week" className="g-link inline-flex min-h-[44px] items-center text-sm" data-testid="this-week-all-link">{t('Full week')}</Link>
      </div>

      <div className="flex min-w-0 items-center gap-4">
        {ring.max !== null ? (
          <Ring value={ring.value} max={ring.max} size={104} strokeWidth={10} label={ring.label} sub={t('km')} ariaLabel={ring.ariaLabel} />
        ) : (
          <p className="m-0 shrink-0" aria-label={ring.ariaLabel}>
            <span className="g-big g-num">{ring.label}</span>
            <span className="g-unit"> {t('km')}</span>
          </p>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <p className="g-small g-sub m-0">{ring.sub}</p>
          <p className="g-small m-0 text-g-text">{ring.progressText}</p>
          <p className="g-small g-muted m-0">{runsText}</p>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-1" data-testid="this-week-plan">
        {plannedTotal > 0 ? (
          adherence || execution ? (
            <p className="g-body m-0 flex flex-wrap items-baseline gap-x-1.5">
              {adherence ? (
                <span title={t(ADHERENCE_HINT)} aria-label={adherence.ariaLabel}>
                  <span className={cn('g-num font-semibold', PLAN_SCORE_TEXT_CLASS[adherence.tone])}>{adherence.value}</span>
                  <span className="g-sub"> {adherence.unit}</span>
                </span>
              ) : null}
              {adherence && execution ? <span className="g-muted" aria-hidden="true">·</span> : null}
              {execution ? (
                <span title={t(EXECUTION_HINT)} aria-label={execution.ariaLabel}>
                  <span className={cn('g-num font-semibold', PLAN_SCORE_TEXT_CLASS[execution.tone])}>{execution.value}</span>
                  <span className="g-sub"> {execution.unit}</span>
                </span>
              ) : null}
            </p>
          ) : (
            <p className="g-small g-sub m-0">{t('Nothing due yet · {count} planned', { count: plannedTotal })}</p>
          )
        ) : (
          <p className="g-small g-sub m-0">{t('No planned workouts this week.')}</p>
        )}
        {plannedTotal > 0 && countsText ? <p className="g-small g-muted m-0">{countsText}</p> : null}
      </div>

      <WeeklyMileageChart points={mileage} />

      {changeItems.length > 0 ? (
        <p className="g-small g-sub m-0 flex flex-wrap gap-x-4 gap-y-1" data-testid="week-change-row">
          <span className="g-muted">{t('vs last week')}</span>
          {changeItems.map((item) => (
            <span key={item.key}>{item.label} <span className="g-num font-medium text-g-text">{item.value}</span></span>
          ))}
        </p>
      ) : null}
      <p className="g-small g-muted m-0 flex flex-wrap items-center justify-between gap-x-3">
        {rangeLabel ? <span><bdi>{rangeLabel}</bdi> · {t('Sunday-Saturday')}</span> : <span />}
        <Link to="/progress" className="g-link">{t('Weekly comparison')}</Link>
      </p>
    </GlassCard>
  );
}

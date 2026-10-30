// The top card of Progress: km of the chosen period so far, against the same point of the period before,
// how much of the plan is done, and three small numbers (runs, running time, key workouts as done of due).
import { useId } from 'react';
import { t, ltr } from '../../i18n/i18n';
import type { PeriodHero, PeriodWindow } from '../../utils/progressPeriods';
import { formatHoursMinutes, formatKm, heroLabel, sameTimeText } from '../../utils/progressText';
import { GlassCard, ProgressBar } from '../glass';
import { ProgressTile, TileUnit } from './ProgressCardParts';

/** Below this percent the change is left out of the delta pill (noise). */
const SHOWN_PERCENT = 3;

export function PeriodHeroCard({ window, hero }: { window: PeriodWindow; hero: PeriodHero }) {
  const titleId = useId();
  const { current, previous, deltaKm, deltaPercent, plannedKm, keyWorkouts } = hero;
  const same = sameTimeText(window);
  const planPercent = plannedKm ? Math.round((current.km / plannedKm) * 100) : 0;
  const planShare = Math.min(100, planPercent);
  // Past the plan, "72 of 29" reads as a typo: "72 ק״מ · תוכננו 29 לשבוע", and the label keeps the real percent.
  const overPlan = Boolean(plannedKm) && current.km > (plannedKm ?? 0);

  return (
    <GlassCard
      as="section"
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-4 bg-[linear-gradient(160deg,rgba(229,139,255,.16)_0%,rgba(255,255,255,.05)_55%,rgba(255,255,255,.035)_100%)]"
      data-testid="progress-hero"
    >
      <h2 id={titleId} className="m-0 text-[15px] font-normal text-g-text-2 lg:text-[17px]">{heroLabel(window)}</h2>

      <p className="m-0 flex items-baseline gap-2" data-testid="progress-hero-km">
        <span className="g-num text-[56px] font-bold leading-none tracking-[-.02em] text-g-text lg:text-[60px]">{formatKm(current.km)}</span>
        <span className="text-[20px] font-medium text-g-text-2">{t('km')}</span>
      </p>

      {previous && deltaKm !== null && deltaKm !== 0 ? (
        <p
          className={
            deltaKm >= 0
              ? 'm-0 self-start rounded-full bg-[rgba(95,212,154,.14)] px-3 py-1 text-[14.5px] leading-snug text-balance text-[var(--g-good-soft)] lg:text-[15px]'
              : 'm-0 self-start rounded-full bg-white/[.07] px-3 py-1 text-[14.5px] leading-snug text-balance text-g-text-2 lg:text-[15px]'
          }
          data-testid="progress-hero-delta"
        >
          {deltaKm >= 0 ? (
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="me-1 inline-block align-[-1px]">
              <path d="M6 2 10 7H2z" fill="currentColor" />
            </svg>
          ) : null}
          {deltaKm >= 0
            ? t('{km} km more {same}', { km: formatKm(deltaKm), same })
            : t('{km} km less {same}', { km: formatKm(-deltaKm), same })}
          {deltaKm > 0 && deltaPercent !== null && deltaPercent >= SHOWN_PERCENT ? <span className="g-num"> ({ltr(`+${deltaPercent}%`)})</span> : null}
        </p>
      ) : null}

      {plannedKm ? (
        <ProgressBar
          value={planShare}
          label={t(overPlan
            ? (window.period === 'week' ? '{done} km · {total} planned for the week' : '{done} km · {total} planned for the month')
            : (window.period === 'week' ? '{done} of {total} km planned for the week' : '{done} of {total} km planned for the month'), {
            done: formatKm(current.km),
            total: formatKm(plannedKm),
          })}
          valueLabel={ltr(`${planPercent}%`)}
          className="[&_.g-progress]:h-2.5 [&_.g-small]:text-[14px] lg:[&_.g-small]:text-[15px]"
        />
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <ProgressTile label={t('Runs')} testId="progress-hero-runs">{current.runs}</ProgressTile>
        <ProgressTile label={t('Running time')}>
          {formatHoursMinutes(current.seconds)}
          <TileUnit>{t('hr')}</TileUnit>
        </ProgressTile>
        <ProgressTile label={t('Key workouts')}>{keyWorkouts.due > 0 ? ltr(`${keyWorkouts.done}/${keyWorkouts.due}`) : '—'}</ProgressTile>
      </div>
    </GlassCard>
  );
}

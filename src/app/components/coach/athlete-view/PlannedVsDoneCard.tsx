import { useEffect, useMemo, useState } from 'react';
import { getCoachAthleteWeeklySummary } from '../../../api/coach';
import type { AthleteWeeklySummaryResponse } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import {
  buildPlannedVsDoneWeeks,
  listWeekStarts,
  summarizePlannedVsDone,
} from '../../../utils/plannedVsDoneWeeks';
import { GlassCard } from '../../glass';

type Props = {
  athleteId: string;
  todayIso: string;
  /** Changes when the data behind the chart changes (a saved target, a linked run). */
  reloadKey?: number;
};

/** Twelve weeks of planned against done kilometres. Time flows right to left, like every sequence in the app. */
export function PlannedVsDoneCard({ athleteId, todayIso, reloadKey = 0 }: Props) {
  const weekStarts = useMemo(() => listWeekStarts(todayIso), [todayIso]);
  const [summaries, setSummaries] = useState<Record<string, AthleteWeeklySummaryResponse | null>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.allSettled(weekStarts.map((weekStart) => getCoachAthleteWeeklySummary(athleteId, weekStart))).then((results) => {
      if (cancelled) return;
      const next: Record<string, AthleteWeeklySummaryResponse | null> = {};
      results.forEach((result, index) => {
        next[weekStarts[index]] = result.status === 'fulfilled' ? result.value : null;
      });
      setSummaries(next);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [athleteId, weekStarts, reloadKey]);

  const weeks = useMemo(() => buildPlannedVsDoneWeeks(weekStarts, summaries, todayIso), [weekStarts, summaries, todayIso]);
  const totals = useMemo(() => summarizePlannedVsDone(weeks), [weeks]);
  const loadedAny = weeks.some((week) => week.plannedKm !== null);
  const hasData = weeks.some((week) => !week.empty);
  const description = weeks
    .filter((week) => !week.empty)
    .map((week) => t('Week of {label}: planned {planned}, done {done}', {
      label: formatMonthDay(week.weekStart),
      planned: Math.round(week.plannedKm ?? 0),
      done: Math.round(week.doneKm ?? 0),
    }))
    .join('; ');

  return (
    <GlassCard as="section" aria-labelledby="athlete-planned-vs-done" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="g-label m-0" id="athlete-planned-vs-done">{t('Planned vs done · 12 weeks')}</h2>
        {totals.percent !== null ? (
          <span className="g-small g-sub g-num">{t('{done} of {planned} km ({percent}%)', { done: Math.round(totals.doneKm), planned: Math.round(totals.plannedKm), percent: totals.percent })}</span>
        ) : null}
      </div>

      {loading ? (
        <p className="g-small g-muted m-0" role="status">{t('Loading...')}</p>
      ) : !loadedAny ? (
        <p className="g-small g-muted m-0">{t('The weekly history is not available yet.')}</p>
      ) : !hasData ? (
        <p className="g-small g-muted m-0">{t('No planned or completed kilometres in the last 12 weeks.')}</p>
      ) : (
        <>
          <div className="flex h-36 min-w-0 items-end gap-1.5 md:h-44 md:gap-2" role="img" aria-label={t('Planned and done kilometres per week: {description}', { description })}>
            {weeks.map((week) => (
              <div
                key={week.weekStart}
                className="flex h-full min-w-0 flex-1 items-end justify-center gap-[3px]"
                title={t('Week of {label}: planned {planned}, done {done}', { label: formatMonthDay(week.weekStart), planned: Math.round(week.plannedKm ?? 0), done: Math.round(week.doneKm ?? 0) })}
                data-current={week.isCurrentWeek ? 'true' : undefined}
              >
                <div className="w-full max-w-[14px] rounded-t-[6px]" style={{ height: `${week.plannedHeight}%`, background: 'color-mix(in srgb, var(--g-planned) 38%, transparent)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--g-planned) 70%, transparent)' }} />
                <div className="w-full max-w-[14px] rounded-t-[6px]" style={{ height: `${week.doneHeight}%`, background: 'color-mix(in srgb, var(--g-actual) 78%, transparent)', opacity: week.isCurrentWeek ? 0.75 : 1 }} />
              </div>
            ))}
          </div>
          <div className="flex min-w-0 gap-1.5 md:gap-2" aria-hidden="true">
            {weeks.map((week, index) => (
              <span key={week.weekStart} className="t-caption g-muted min-w-0 flex-1 text-center">
                {index % 3 === 0 || week.isCurrentWeek ? formatMonthDay(week.weekStart).replace(/\s/g, '\u00a0') : ''}
              </span>
            ))}
          </div>
          <div className="g-small g-sub flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: 'color-mix(in srgb, var(--g-planned) 38%, transparent)', boxShadow: 'inset 0 0 0 1px var(--g-planned)' }} aria-hidden="true" />{t('Planned')}</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: 'color-mix(in srgb, var(--g-actual) 78%, transparent)' }} aria-hidden="true" />{t('Done')}</span>
          </div>
        </>
      )}
    </GlassCard>
  );
}

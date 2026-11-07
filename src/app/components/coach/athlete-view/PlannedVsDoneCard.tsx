import { useEffect, useMemo, useState } from 'react';
import { getCoachAthletePlanVsActual } from '../../../api/coach';
import type { PlanVsActualWeekResponse } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { isOverPlan } from '../../../utils/kmVsPlan';
import { formatMonthDay } from '../../../utils/coachGlass';
import {
  PLANNED_VS_DONE_WEEKS,
  buildPlannedVsDoneWeeks,
  describePlannedVsDoneWeek,
  summarizePlannedVsDone,
  summarizeTargetHits,
  type PlannedVsDoneWeek,
} from '../../../utils/plannedVsDoneWeeks';
import { GlassCard } from '../../glass';

type Props = {
  athleteId: string;
  /** Changes when the data behind the chart changes (a saved target, a linked run). */
  reloadKey?: number;
  /** Performance tab: a dashed target mark per week, a "target" legend entry and the "met the target in N of M weeks" line. */
  showTarget?: boolean;
};

type Load = { status: 'loading' } | { status: 'ready'; weeks: PlanVsActualWeekResponse[] } | { status: 'error' };

// One call for the whole range (it was 12 weekly summaries).
function usePlannedVsDone(athleteId: string, reloadKey: number) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    setLoad({ status: 'loading' });
    getCoachAthletePlanVsActual(athleteId, PLANNED_VS_DONE_WEEKS)
      .then((data) => { if (!cancelled) setLoad({ status: 'ready', weeks: data.weeks ?? [] }); })
      .catch(() => { if (!cancelled) setLoad({ status: 'error' }); });
    return () => { cancelled = true; };
  }, [athleteId, reloadKey]);
  return load;
}

// Selection of one week; a new range lets go of it.
function useWeeks(load: Load, withTarget = false) {
  const weeks = useMemo(() => buildPlannedVsDoneWeeks(load.status === 'ready' ? load.weeks : null, { withTarget }), [load, withTarget]);
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => { setSelected(null); }, [weeks]);
  return { weeks, selected, setSelected, picked: selected !== null ? weeks[selected] : undefined };
}

const PLANNED_FILL = 'color-mix(in srgb, var(--g-planned) 38%, transparent)';
const PLANNED_EDGE = 'inset 0 0 0 1px color-mix(in srgb, var(--g-planned) 70%, transparent)';
const DONE_FILL = 'color-mix(in srgb, var(--g-actual) 78%, transparent)';
const TARGET_COLOR = 'var(--g-text-2)';

/** The bar pairs. Hover (mouse) or tap a week to read it; tapping it again lets go. Time flows right to left. */
function WeekBars({ weeks, selected, onSelect, className, showTarget = false }: { weeks: PlannedVsDoneWeek[]; selected: number | null; onSelect: (index: number | null) => void; className: string; showTarget?: boolean }) {
  return (
    <div className={`flex min-w-0 items-end ${className}`} onPointerLeave={(event) => { if (event.pointerType === 'mouse') onSelect(null); }}>
      {weeks.map((week, index) => (
        <button
          key={week.weekStart}
          type="button"
          className={`g-pvd-week relative flex h-full min-w-0 flex-1 items-end justify-center gap-[3px]${selected === index ? ' is-selected' : ''}`}
          aria-label={describePlannedVsDoneWeek(week)}
          aria-pressed={selected === index}
          data-current={week.isCurrentWeek ? 'true' : undefined}
          data-testid="planned-vs-done-week"
          onPointerEnter={(event) => { if (event.pointerType === 'mouse') onSelect(index); }}
          onClick={() => onSelect(selected === index ? null : index)}
        >
          {showTarget && week.targetHeight > 0 ? (
            <span className="pointer-events-none absolute inset-x-0 border-t border-dashed" style={{ bottom: `${week.targetHeight}%`, borderColor: TARGET_COLOR }} data-testid="planned-vs-done-target" aria-hidden="true" />
          ) : null}
          <span className="w-full max-w-[14px] rounded-t-[6px]" style={{ height: `${week.plannedHeight}%`, background: PLANNED_FILL, boxShadow: PLANNED_EDGE }} />
          <span className="w-full max-w-[14px] rounded-t-[6px]" style={{ height: `${week.doneHeight}%`, background: DONE_FILL, opacity: week.isCurrentWeek ? 0.75 : 1 }} />
        </button>
      ))}
    </div>
  );
}

/** Thirteen weeks of planned against done kilometres (athlete page, computer and phone). */
export function PlannedVsDoneCard({ athleteId, reloadKey = 0, showTarget = false }: Props) {
  const load = usePlannedVsDone(athleteId, reloadKey);
  const { weeks, selected, setSelected, picked } = useWeeks(load, showTarget);
  const hits = useMemo(() => summarizeTargetHits(weeks), [weeks]);
  const totals = useMemo(() => summarizePlannedVsDone(weeks), [weeks]);
  const hasData = weeks.some((week) => !week.empty);

  return (
    <GlassCard as="section" aria-labelledby="athlete-planned-vs-done" className="flex min-w-0 flex-col gap-3" data-testid="planned-vs-done">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="g-label m-0" id="athlete-planned-vs-done">{t('Planned vs done · 13 weeks')}</h2>
        {totals.percent !== null ? (
          <span className="g-small g-sub g-num">{t(isOverPlan(totals.doneKm, totals.plannedKm) ? '{done} km · {planned} planned ({percent}%)' : '{done} of {planned} km ({percent}%)', { done: Math.round(totals.doneKm), planned: Math.round(totals.plannedKm), percent: totals.percent })}</span>
        ) : null}
      </div>

      {load.status === 'loading' ? (
        <p className="g-small g-muted m-0" role="status">{t('Loading...')}</p>
      ) : load.status === 'error' ? (
        <p className="g-small g-muted m-0">{t('The weekly history is not available yet.')}</p>
      ) : !hasData ? (
        <p className="g-small g-muted m-0">{t('No planned or completed kilometres in the last 13 weeks.')}</p>
      ) : (
        <>
          <p className={`g-small g-num m-0 ${picked ? 'text-g-text' : 'g-muted'}`} aria-live="polite" data-testid="planned-vs-done-line">
            {picked ? describePlannedVsDoneWeek(picked) : t('Tap a week to see its kilometres.')}
          </p>
          <WeekBars weeks={weeks} selected={selected} onSelect={setSelected} className="h-36 gap-1.5 md:h-44 md:gap-2" showTarget={showTarget} />
          <div className="flex min-w-0 gap-1.5 md:gap-2" aria-hidden="true">
            {weeks.map((week, index) => (
              <span key={week.weekStart} className="t-caption g-muted min-w-0 flex-1 text-center">
                {index % 3 === 0 || week.isCurrentWeek ? formatMonthDay(week.weekStart).replace(/\s/g, ' ') : ''}
              </span>
            ))}
          </div>
          <div className="g-small g-sub flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: PLANNED_FILL, boxShadow: 'inset 0 0 0 1px var(--g-planned)' }} aria-hidden="true" />{t('Planned')}</span>
            <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: DONE_FILL }} aria-hidden="true" />{t('Done')}</span>
            {showTarget ? (
              <span className="inline-flex items-center gap-1.5"><span className="inline-block w-3.5 border-t border-dashed" style={{ borderColor: TARGET_COLOR }} aria-hidden="true" />{t('Target')}</span>
            ) : null}
          </div>
          {showTarget && hits.of > 0 ? (
            <p className="g-small g-sub g-num m-0" data-testid="planned-vs-done-hits">{t('Met the target in {hit} of the last {of} weeks', { hit: hits.hit, of: hits.of })}</p>
          ) : null}
        </>
      )}
    </GlassCard>
  );
}

/**
 * The peek's 13 bar pairs: title + legend (planned / done) above, the range under. A tapped (or hovered) week
 * reads in place of the legend, so the card never changes height.
 */
export function PlannedVsDonePeek({ athleteId }: { athleteId: string }) {
  const load = usePlannedVsDone(athleteId, 0);
  const { weeks, selected, setSelected, picked } = useWeeks(load);
  return (
    <section className="g-peek-trend" aria-label={t('Planned vs done · 13 weeks')} data-testid="peek-planned-vs-done">
      <div className="g-peek-trend-head g-small g-sub flex min-w-0 items-center justify-between gap-3">
        {picked ? (
          <p className="g-num m-0 min-w-0 text-g-text" aria-live="polite" data-testid="planned-vs-done-line">{describePlannedVsDoneWeek(picked)}</p>
        ) : (
          <>
            <span>{t('13 weeks')}</span>
            <span className="flex items-center gap-3" data-testid="peek-legend">
              <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: PLANNED_FILL, boxShadow: 'inset 0 0 0 1px var(--g-planned)' }} aria-hidden="true" />{t('Planned')}</span>
              <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: DONE_FILL }} aria-hidden="true" />{t('Done')}</span>
            </span>
          </>
        )}
      </div>
      {weeks.length > 0 ? (
        <WeekBars weeks={weeks} selected={selected} onSelect={setSelected} className="g-peek-bars !gap-1" />
      ) : (
        <div className="g-peek-bars" aria-hidden="true" />
      )}
      <div className="g-peek-trend-axis flex justify-between t-caption g-muted" aria-hidden="true">
        <span>{t('13 weeks ago')}</span>
        <span>{t('This week')}</span>
      </div>
    </section>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSeasonPlan } from '../../../api/coach';
import type { SeasonPlan, SeasonPlanContextResponse, SeasonProgress, SeasonRaceOption } from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { deviationText, phaseLabel, progressByWeek, seasonPosition, shownKm, weekSessions } from '../../../utils/seasonPlan.ts';
import { CardChevron, GlassCard, KeyValueRow, ToneBadge } from '../../glass';
import { SeasonArc } from './SeasonArc';
import { SeasonPlanSheet, type SeasonStep } from './SeasonPlanSheet';

export type SeasonPlanCardViewProps = {
  context: SeasonPlanContextResponse;
  savedNote?: boolean;
  onOpen: (step: SeasonStep) => void;
  onAddRace: () => void;
};

function raceLine(name: string, distanceKm: number | null | undefined, daysUntil: number | null) {
  return (
    <p className="g-small g-muted m-0 min-w-0 break-words">
      {name}
      {distanceKm != null ? <> · <bdi dir="ltr">{distanceKm}</bdi> {t('km')}</> : null}
      {daysUntil != null ? <> · {tn(daysUntil, 'in 1 day', 'in {count} days')}</> : null}
    </p>
  );
}

function ApprovedBody({ plan, progress, today }: { plan: SeasonPlan; progress?: SeasonProgress | null; today: string }) {
  const position = seasonPosition(plan, today);
  if (position.state === 'after') return <p className="g-small g-muted m-0">{t('The season is over')}</p>;
  const { week } = position;
  const sessions = weekSessions(plan, week);
  const done = position.state === 'during' ? progressByWeek(progress).get(week.weekStart) : undefined;
  return (
    <>
      <p className="g-small m-0">
        {position.state === 'before'
          ? t('Starts on {date}', { date: formatMonthDay(week.weekStart) })
          : t('Week {week} of {total} · {phase}', { week: week.number, total: plan.weeks.length, phase: phaseLabel(week.phase) })}
      </p>
      <SeasonArc plan={plan} progress={progress} current={position.state === 'during' ? week.number : undefined} compact />
      <div className="flex min-w-0 flex-col gap-1.5">
        <KeyValueRow label={t('Week volume')} value={week.plannedKm != null ? <bdi dir="ltr">{week.plannedKm}</bdi> : '—'} hint={week.plannedKm != null ? t('km') : undefined} />
        {done ? <KeyValueRow label={t('Done this week')} value={<bdi dir="ltr">{shownKm(done.doneKm)}</bdi>} hint={t('km')} /> : null}
        <KeyValueRow label={t('Long run')} value={week.longKm != null ? <bdi dir="ltr">{week.longKm}</bdi> : '—'} hint={week.longKm != null ? t('km') : undefined} />
        <KeyValueRow label={t('Key session')} value={sessions.keyText || '—'} />
      </div>
      {progress?.deviation ? (
        <p className="g-small g-warn m-0 min-w-0 break-words" data-testid="season-deviation">
          {t('Deviation')}: {deviationText(progress.deviation)}
        </p>
      ) : null}
    </>
  );
}

/** The card itself, with no loading of its own, so each state renders in a test. */
export function SeasonPlanCardView({ context, savedNote, onOpen, onAddRace }: SeasonPlanCardViewProps) {
  const { plan, draft, races, progress, today } = context;
  const target: SeasonRaceOption | undefined = races.find((race) => race.goalId === (plan ?? draft)?.raceGoalId);
  const heading = (
    <span className="flex min-w-0 items-center justify-between gap-3">
      <span className="g-label min-w-0">{t('Season plan')}</span>
      <span className="flex shrink-0 items-center gap-2">
        {plan?.status === 'draft' ? <ToneBadge tone="neutral" plain>{t('Draft')}</ToneBadge> : null}
        {plan ? <CardChevron /> : null}
      </span>
    </span>
  );

  if (!plan && !draft) {
    return (
      <GlassCard as="section" className="flex min-w-0 flex-col gap-2" data-testid="season-plan-card">
        <h2 className="g-label m-0">{t('Season plan')}</h2>
        <p className="g-small g-muted m-0">{t('No target race yet. A season starts from a main (A) race.')}</p>
        <button type="button" className="g-btn self-start" onClick={onAddRace} data-testid="season-add-goal">{t('Add a goal')}</button>
      </GlassCard>
    );
  }

  if (!plan) {
    return (
      <GlassCard as="section" className="flex min-w-0 flex-col gap-2" data-testid="season-plan-card">
        <h2 className="g-label m-0">{t('Season plan')}</h2>
        {raceLine(draft!.raceName, draft!.raceDistanceKm, target?.daysUntil ?? null)}
        <button type="button" className="g-btn g-btn-accent self-start" onClick={() => onOpen(0)} data-testid="season-build">{t('Build a season plan')}</button>
      </GlassCard>
    );
  }

  return (
    <GlassCard as="section" className="min-w-0" data-testid="season-plan-card">
      <button type="button" className="g-season-open" onClick={() => onOpen(plan.status === 'approved' ? 2 : 0)}>
        {heading}
        {raceLine(plan.raceName, plan.raceDistanceKm, target?.daysUntil ?? null)}
        {plan.status === 'approved' ? <ApprovedBody plan={plan} progress={progress} today={today} /> : <span className="g-small text-g-text">{t('Continue editing')}</span>}
      </button>
      {savedNote ? <p className="g-small g-muted m-0 mt-2" role="status">{t('Season saved. Only the coaching staff can see it.')}</p> : null}
    </GlassCard>
  );
}

/** The athlete board's season card and its sheet. Coach-only: the athlete has no route to any of this. */
export function SeasonPlanCard({ athleteId, onAddRace }: { athleteId: string; onAddRace: () => void }) {
  const [context, setContext] = useState<SeasonPlanContextResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState<SeasonStep | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const loadRun = useRef(0);

  // Only the newest answer lands: moving to another athlete must never show the last athlete's plan.
  const load = useCallback(async () => {
    const run = ++loadRun.current;
    setFailed(false);
    try {
      const loaded = await getSeasonPlan(athleteId);
      if (run === loadRun.current) setContext(loaded);
    } catch {
      if (run === loadRun.current) setFailed(true);
    }
  }, [athleteId]);

  useEffect(() => {
    setContext(null);
    setSavedNote(false);
    void load();
  }, [load]);

  if (failed) {
    return (
      <GlassCard as="section" className="flex min-w-0 flex-col gap-2" data-testid="season-plan-card">
        <p className="g-small g-muted m-0">{t('Could not load the season plan')}</p>
        <button type="button" className="g-btn self-start" onClick={() => void load()}>{t('Try again')}</button>
      </GlassCard>
    );
  }
  if (!context) return null;

  return (
    <>
      <SeasonPlanCardView
        context={context}
        savedNote={savedNote}
        onOpen={(next) => { setSavedNote(false); setStep(next); }}
        onAddRace={onAddRace}
      />
      {step !== null ? (
        <SeasonPlanSheet
          open
          onOpenChange={(next) => {
            if (next) return;
            setStep(null);
            void load();
          }}
          athleteId={athleteId}
          context={context}
          startStep={step}
          onSaved={(_plan, approvedNow) => { if (approvedNow) setSavedNote(true); }}
          onAddRace={() => { setStep(null); onAddRace(); }}
        />
      ) : null}
    </>
  );
}

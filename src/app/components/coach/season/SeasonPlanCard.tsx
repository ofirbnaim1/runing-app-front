import { useCallback, useEffect, useRef, useState } from 'react';
import { getSeasonPlan, recomputeSeasonPlan } from '../../../api/coach';
import type { SeasonPlan, SeasonPlanContextResponse, SeasonProgress, SeasonRaceOption } from '../../../api/planning-contracts';
import { t, tn } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { blockText, deviationText, goalKindLabel, isLadder, ladderStepText, minutesText, newLadderRequest, phaseLabel, progressByWeek, seasonPosition, shownKm, weekSessions } from '../../../utils/seasonPlan.ts';
import { CardChevron, GlassCard, KeyValueRow, ToneBadge } from '../../glass';
import { SeasonApplySheet } from './SeasonApplySheet';
import { SeasonArc } from './SeasonArc';
import { SeasonChangeSheet } from './SeasonChangeSheet';
import { SeasonPlanSheet, type SeasonStep } from './SeasonPlanSheet';

export type SeasonPlanCardViewProps = {
  context: SeasonPlanContextResponse;
  savedNote?: boolean;
  onOpen: (step: SeasonStep) => void;
  onAddRace: () => void;
  /** Computes an approved plan of earlier rules again; without it the card never offers the update. */
  onRecompute?: () => void;
  recompute?: 'busy' | 'done' | 'failed' | null;
  /** Opens "apply also to"; without it the card does not offer it. */
  onApply?: () => void;
  /** Opens "apply the change also to"; offered only when plans were made from this one. */
  onApplyChange?: () => void;
  /** The athlete whose plan this one was made from, when the plan carries a line of origin. */
  originName?: string;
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

/** A goal with no race: what it is and its approximate date, coach-only like the rest of the card. */
function goalLine(plan: SeasonPlan) {
  return (
    <p className="g-small g-muted m-0 min-w-0 break-words" data-testid="season-goal-line">
      {goalKindLabel(plan.goalKind, plan.raceName)} · {formatMonthDay(plan.raceDate)}
    </p>
  );
}

function Minutes({ value }: { value: number | null | undefined }) {
  return value == null ? <>—</> : <bdi dir="ltr">{minutesText(value)}</bdi>;
}

/** This week of a ladder plan, in minutes. */
function LadderRows({ week, done }: { week: SeasonPlan['weeks'][number]; done?: ReturnType<ReturnType<typeof progressByWeek>['get']> }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <KeyValueRow label={t('Time this week')} value={<Minutes value={week.weekMinutes} />} />
      {done ? <KeyValueRow label={t('Done this week')} value={<Minutes value={done.doneMinutes ?? 0} />} /> : null}
      <KeyValueRow
        label={t('Sessions')}
        value={done
          ? t('{done} of {total}', { done: done.sessionsDone ?? 0, total: done.sessionsPlanned ?? week.sessions ?? 0 })
          : <bdi dir="ltr">{week.sessions ?? '—'}</bdi>}
      />
      <KeyValueRow label={t('Longest non-stop run')} value={<Minutes value={week.continuousMinutes} />} />
      {week.ladderStep != null ? (
        <KeyValueRow label={t('Ladder step')} value={<><bdi dir="ltr">{week.ladderStep}</bdi> · {ladderStepText(week.ladderStep)}</>} />
      ) : null}
    </div>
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
      {isLadder(plan) ? <LadderRows week={week} done={done} /> : <div className="flex min-w-0 flex-col gap-1.5">
        <KeyValueRow label={t('Week volume')} value={week.plannedKm != null ? <bdi dir="ltr">{week.plannedKm}</bdi> : '—'} hint={week.plannedKm != null ? t('km') : undefined} />
        {done ? <KeyValueRow label={t('Done this week')} value={<bdi dir="ltr">{shownKm(done.doneKm)}</bdi>} hint={t('km')} /> : null}
        <KeyValueRow label={t('Long run')} value={week.longKm != null ? <bdi dir="ltr">{week.longKm}</bdi> : '—'} hint={week.longKm != null ? t('km') : undefined} />
        <KeyValueRow label={t('Key session')} value={sessions.keyText || '—'} />
      </div>}
      {progress?.deviation ? (
        <p className="g-small g-warn m-0 min-w-0 break-words" data-testid="season-deviation">
          {t('Deviation')}: {deviationText(progress.deviation, isLadder(plan))}
        </p>
      ) : null}
    </>
  );
}

/** The card itself, with no loading of its own, so each state renders in a test. */
export function SeasonPlanCardView({ context, savedNote, onOpen, onAddRace, onRecompute, recompute, onApply, onApplyChange, originName }: SeasonPlanCardViewProps) {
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
        <p className="g-small g-muted m-0">{t('No goal yet. Pick a race, or a goal with no race like 5 km non-stop.')}</p>
        <span className="flex min-w-0 flex-wrap gap-2">
          <button type="button" className="g-btn g-btn-accent" onClick={() => onOpen(0)} data-testid="season-build">{t('Build a season plan')}</button>
          <button type="button" className="g-btn" onClick={onAddRace} data-testid="season-add-goal">{t('Add a goal')}</button>
        </span>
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
        {isLadder(plan) ? goalLine(plan) : plan.noRace ? <p className="g-small g-muted m-0 min-w-0 break-words" data-testid="season-block-line">{blockText(plan)}</p> : raceLine(plan.raceName, plan.raceDistanceKm, target?.daysUntil ?? null)}
        {plan.status === 'approved' ? <ApprovedBody plan={plan} progress={progress} today={today} /> : <span className="g-small text-g-text">{t('Continue editing')}</span>}
      </button>
      {savedNote ? <p className="g-small g-muted m-0 mt-2" role="status">{t('Season saved. Only the coaching staff can see it.')}</p> : null}
      {plan.copiedFromAthleteId && plan.copiedAt ? (
        <p className="g-small g-muted m-0 mt-2 min-w-0 break-words" data-testid="season-origin">
          {originName
            ? t('Made from the plan of {name} · {date}', { name: originName, date: formatMonthDay(plan.copiedAt.slice(0, 10)) })
            : t("Made from another athlete's plan · {date}", { date: formatMonthDay(plan.copiedAt.slice(0, 10)) })}
        </p>
      ) : null}
      {onApply && !isLadder(plan) ? (
        <span className="mt-3 flex min-w-0 flex-wrap gap-2">
          <button type="button" className="g-btn" onClick={onApply} data-testid="season-apply">{t('Apply also to…')}</button>
          {onApplyChange && (context.copyCount ?? 0) > 0 ? (
            <button type="button" className="g-btn" onClick={onApplyChange} data-testid="season-apply-change">{t('Apply the change also to…')}</button>
          ) : null}
        </span>
      ) : null}
      {plan.status === 'approved' && context.warnings.some((warning) => warning.code === 'rules_updated') && onRecompute ? (
        <div className="mt-3 flex min-w-0 flex-col gap-2 border-t border-g-hair pt-3" data-testid="season-rules-updated">
          <p className="g-small m-0 min-w-0 break-words">{t('Computed by the earlier rules. It stays as you approved it until you update it.')}</p>
          <p className="g-small g-muted m-0 min-w-0 break-words">{t('New: a reduction week cuts volume only, the long run and the sessions keep their size.')}</p>
          <button type="button" className="g-btn self-start" onClick={onRecompute} disabled={recompute === 'busy'} data-testid="season-recompute">
            {recompute === 'busy' ? t('Updating…') : t('Update by the current rules')}
          </button>
          {recompute === 'failed' ? <p className="g-small g-warn m-0" role="alert">{t('Could not update the season plan')}</p> : null}
        </div>
      ) : null}
      {recompute === 'done' ? <p className="g-small g-muted m-0 mt-2" role="status" data-testid="season-recomputed">{t('Season updated by the current rules. Weeks already run or sent did not change.')}</p> : null}
    </GlassCard>
  );
}

/** The athlete board's season card and its sheet. Coach-only: the athlete has no route to any of this. */
export function SeasonPlanCard({ athleteId, onAddRace, athleteNames }: {
  athleteId: string;
  onAddRace: () => void;
  /** The club's athletes by id: the names "apply also to" lists. Without them the card does not offer it. */
  athleteNames?: Readonly<Record<string, string>>;
}) {
  const [applying, setApplying] = useState(false);
  const [changing, setChanging] = useState(false);
  const nameOf = useCallback((id: string) => athleteNames?.[id] ?? t('Athlete'), [athleteNames]);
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

  const [recompute, setRecompute] = useState<'busy' | 'done' | 'failed' | null>(null);

  useEffect(() => {
    setContext(null);
    setSavedNote(false);
    setRecompute(null);
    void load();
  }, [load]);

  const update = useCallback(async () => {
    setRecompute('busy');
    try {
      await recomputeSeasonPlan(athleteId);
      await load();
      setRecompute('done');
    } catch {
      setRecompute('failed');
    }
  }, [athleteId, load]);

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
        onOpen={(next) => { setSavedNote(false); setRecompute(null); setStep(next); }}
        onAddRace={onAddRace}
        onRecompute={() => void update()}
        recompute={recompute}
        onApply={athleteNames && context.plan ? () => setApplying(true) : undefined}
        onApplyChange={athleteNames && context.plan ? () => setChanging(true) : undefined}
        originName={context.plan?.copiedFromAthleteId ? athleteNames?.[context.plan.copiedFromAthleteId] : undefined}
      />
      {changing && context.plan ? (
        <SeasonChangeSheet
          open
          onOpenChange={(next) => { if (!next) setChanging(false); }}
          athleteId={athleteId}
          sourceName={nameOf(athleteId)}
          nameOf={nameOf}
        />
      ) : null}
      {applying && context.plan ? (
        <SeasonApplySheet
          open
          onOpenChange={(next) => { if (!next) setApplying(false); }}
          athleteId={athleteId}
          plan={context.plan}
          sourceName={nameOf(athleteId)}
          nameOf={nameOf}
        />
      ) : null}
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
          seed={context.plan || context.draft ? null : newLadderRequest(context.today)}
        />
      ) : null}
    </>
  );
}

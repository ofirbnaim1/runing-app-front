import { useEffect, useMemo, useState } from 'react';
import { getPlanningAthletes, getWeekAutofillContext, getWorkoutTemplates, listCoachAssignments } from '../../../api/coach';
import type { AssignedWorkout, SeasonPlan, SeasonWeek, WeekAutofillAthleteContext, WorkoutTemplate } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { getPlanningSession } from '../../../planning-session';
import { BottomSheet, GlassCard } from '../../glass';
import type { AthletePaceContext } from '../../coach-board/athlete-estimate.ts';
import { ProposalWorkoutPeek } from '../../coach-board/ProposalWorkoutPeek';
import { describeBoardDay, todayIsoDate } from '../../planning/assignment-board';
import { ProposalDayRows, ProposalStats, ProposalStrip, suggestionTitle } from '../../coach-board/ProposalWeekView';
import { seasonWeekForProposal } from '../../coach-board/season-proposal.ts';
import { addDays } from '../../coach-board/week-autofill.ts';
import { computeWeekProposal, firstWeekAutofill, type ProposalTemplate } from '../../coach-board/week-proposal.ts';
import { proposalPool, proposalWorkoutSteps } from '../../coach-board/week-proposal-catalog.ts';
import { cellsKm, longKmOf, proposedCells, qualityCount, shortDate } from '../../coach-board/week-proposal-view.ts';

export type SeasonWeekPreviewProps = {
  plan: SeasonPlan;
  /** The week as the coach is editing it: every change shows here at once. */
  week: SeasonWeek;
  /** Opens the weekly approval on this athlete and week: where a proposed workout is really chosen and changed. */
  onOpenProposal?: (weekStart: string) => void;
};

type Loaded = {
  weekStart: string;
  athlete: WeekAutofillAthleteContext;
  templates: ProposalTemplate[];
  /** The Library as saved: the steps of a proposed workout come from it. */
  library: WorkoutTemplate[];
  pace: AthletePaceContext;
  athleteName: string;
  assignments: AssignedWorkout[];
  today: string;
};

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: Loaded };

/**
 * The workouts the weekly proposal will suggest for this season week, drawn exactly as the "שבוע מוצע" screen draws a
 * week: the same engine, the athlete's own paces and Library, and the same strip and day rows. Nothing is saved.
 */
export function SeasonWeekPreview({ plan, week, onOpenProposal }: SeasonWeekPreviewProps) {
  const { clubId, coachEmail } = getPlanningSession();
  const [state, setState] = useState<State>({ status: 'loading' });
  const weekStart = week.weekStart.slice(0, 10);

  useEffect(() => {
    let alive = true;
    setState({ status: 'loading' });
    Promise.all([
      getWeekAutofillContext({ clubId, coachEmail, weekStart, athleteIds: plan.athleteId }),
      getPlanningAthletes(clubId),
      getWorkoutTemplates(clubId),
      listCoachAssignments({ clubId, athleteId: plan.athleteId, dateFrom: weekStart, dateTo: addDays(weekStart, 6) }),
    ]).then(([context, athletes, templates, assignments]) => {
      if (!alive) return;
      const athlete = context.athletes.find((item) => item.athleteId === plan.athleteId);
      if (!athlete) { setState({ status: 'error' }); return; }
      const profile = (athletes.items ?? []).find((item) => item.athleteId === plan.athleteId);
      const live = (templates.items ?? []).filter((template) => template.status !== 'archived');
      setState({
        status: 'ready',
        data: {
          weekStart,
          athlete,
          templates: proposalPool(live, { anchors: profile?.paceAnchors, thresholdPaceSeconds: profile?.thresholdPaceSeconds }),
          library: live,
          pace: { anchors: profile?.paceAnchors, thresholdPaceSeconds: profile?.thresholdPaceSeconds },
          athleteName: profile?.displayName ?? '',
          assignments: (assignments.items ?? []).filter((item) => item.athleteId === plan.athleteId),
          today: context.today && context.weekStart === weekStart ? context.today : todayIsoDate(),
        },
      });
    }).catch(() => { if (alive) setState({ status: 'error' }); });
    return () => { alive = false; };
  }, [clubId, coachEmail, plan.athleteId, weekStart]);

  const data = state.status === 'ready' ? state.data : null;
  const season = useMemo(() => seasonWeekForProposal(plan, week), [plan, week]);
  const result = useMemo(() => {
    if (!data) return undefined;
    const input = { athlete: { ...data.athlete, season }, assignments: data.assignments, weekStart: data.weekStart, today: data.today };
    return data.athlete.history
      ? computeWeekProposal({ ...input, templates: data.templates, mode: 'normal' })
      : firstWeekAutofill(input);
  }, [data, season]);
  const cells = useMemo(() => (data ? proposedCells(data.weekStart, data.assignments, result) : []), [data, result]);
  // The weekly approval takes this week and the next one: only there a workout is really chosen, so only those
  // weeks lead to it, and only once the plan is approved (a draft does not feed the proposal).
  const canOpenProposal = Boolean(onOpenProposal && data && plan.status === 'approved'
    && data.weekStart >= addDays(data.today, -6) && data.weekStart <= addDays(data.today, 7));
  // The proposed workout the coach opened: its structure and the athlete's paces, read only.
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId ? (result?.suggestions ?? []).find((item) => item.id === openId) : undefined;
  const openedSteps = useMemo(
    () => (opened && data ? opened.custom?.steps ?? proposalWorkoutSteps(data.library, opened.templateId) : []),
    [opened, data],
  );

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label={t('Workouts the proposal will suggest')} data-testid="season-week-preview">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 className="g-body font-semibold text-g-text">{t('Workouts the proposal will suggest')}</h3>
        <span className="g-caption g-muted">{t("With the athlete's paces and your Library, as on the week proposal. Nothing is saved.")}</span>
        <span className="g-caption g-muted" data-testid="season-preview-estimate">{t('An estimate. The final choice is made each week, by what was run before it.')}</span>
      </div>
      {state.status === 'loading' ? (
        <GlassCard padding="md"><span className="g-small g-muted">{t('Loading the week…')}</span></GlassCard>
      ) : state.status === 'error' || !data ? (
        <GlassCard padding="md"><span className="g-small g-muted">{t('The proposal for this week could not be loaded')}</span></GlassCard>
      ) : (
        <>
          <GlassCard padding="md" className="flex min-w-0 flex-col gap-3">
            <ProposalStats km={Math.round(cellsKm(cells) * 10) / 10} quality={qualityCount(cells)} longKm={longKmOf(result, cells)} />
            <ProposalStrip weekStart={data.weekStart} cells={cells} />
          </GlassCard>
          <ProposalDayRows
            weekStart={data.weekStart}
            assignments={data.assignments}
            suggestions={result?.suggestions ?? []}
            racePlans={result?.racePlans ?? []}
            blockedDates={data.athlete.blockedDates ?? []}
            onEdit={(_date, suggestionId) => setOpenId(suggestionId)}
          />
          {result?.proposal?.notes.length ? (
            <GlassCard padding="md" className="flex min-w-0 flex-col gap-1">
              <b className="g-small">{t('Notes')}</b>
              {result.proposal.notes.map((line) => <span key={line} className="g-small text-g-text-2">{line}</span>)}
            </GlassCard>
          ) : null}
        </>
      )}
      {opened && data ? (
        <BottomSheet
          open
          onOpenChange={(next) => { if (!next) setOpenId(null); }}
          size="md"
          title={`${suggestionTitle(opened)} · ${describeBoardDay(opened.date)?.weekday ?? ''} ${shortDate(opened.date)}`}
          description={data.athleteName}
          footer={<button type="button" className="g-btn g-btn-accent w-full" onClick={() => setOpenId(null)} data-testid="season-workout-close">{t('Back to the week')}</button>}
          data-testid="season-workout-sheet"
        >
          <div className="flex min-w-0 flex-col gap-3">
            {opened.code ? <bdi dir="ltr" className="g-num g-body font-semibold text-g-text text-start">{opened.code}</bdi> : null}
            <span className="g-small text-g-text-2">{t('{km} km', { km: Math.round(opened.km * 10) / 10 })}</span>
            {openedSteps.length > 0 ? (
              <ProposalWorkoutPeek steps={openedSteps} pace={data.pace} athleteId={plan.athleteId} name={opened.code || opened.name || suggestionTitle(opened)} />
            ) : (
              <span className="g-small g-muted">{opened.kind === 'easy' ? t('An easy run with no pace target and no parts.') : t('This run has no parts: one stretch at an easy effort.')}</span>
            )}
            {canOpenProposal ? (
              <button type="button" className="g-btn self-start" onClick={() => onOpenProposal!(data.weekStart)} data-testid="season-workout-to-proposal">
                {t('Change it in the proposed week')}
              </button>
            ) : (
              <span className="g-caption g-muted">{t('For reading only. The workout is chosen for good in its own week, in the proposed week.')}</span>
            )}
          </div>
        </BottomSheet>
      ) : null}
    </section>
  );
}

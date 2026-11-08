import { useEffect, useMemo, useState } from 'react';
import { getPlanningAthletes, getWeekAutofillContext, getWorkoutTemplates, listCoachAssignments } from '../../../api/coach';
import type { AssignedWorkout, SeasonPlan, SeasonWeek, WeekAutofillAthleteContext } from '../../../api/planning-contracts';
import { t } from '../../../i18n/i18n.ts';
import { getPlanningSession } from '../../../planning-session';
import { GlassCard } from '../../glass';
import { todayIsoDate } from '../../planning/assignment-board';
import { ProposalDayRows, ProposalStats, ProposalStrip } from '../../coach-board/ProposalWeekView';
import { seasonWeekForProposal } from '../../coach-board/season-proposal.ts';
import { addDays } from '../../coach-board/week-autofill.ts';
import { computeWeekProposal, firstWeekAutofill, type ProposalTemplate } from '../../coach-board/week-proposal.ts';
import { proposalPool } from '../../coach-board/week-proposal-catalog.ts';
import { cellsKm, longKmOf, proposedCells, qualityCount } from '../../coach-board/week-proposal-view.ts';

export type SeasonWeekPreviewProps = {
  plan: SeasonPlan;
  /** The week as the coach is editing it: every change shows here at once. */
  week: SeasonWeek;
};

type Loaded = {
  weekStart: string;
  athlete: WeekAutofillAthleteContext;
  templates: ProposalTemplate[];
  assignments: AssignedWorkout[];
  today: string;
};

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: Loaded };

/**
 * The workouts the weekly proposal will suggest for this season week, drawn exactly as the "שבוע מוצע" screen draws a
 * week: the same engine, the athlete's own paces and Library, and the same strip and day rows. Nothing is saved.
 */
export function SeasonWeekPreview({ plan, week }: SeasonWeekPreviewProps) {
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

  return (
    <section className="flex min-w-0 flex-col gap-3" aria-label={t('Workouts the proposal will suggest')} data-testid="season-week-preview">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 className="g-body font-semibold text-g-text">{t('Workouts the proposal will suggest')}</h3>
        <span className="g-caption g-muted">{t("With the athlete's paces and your Library, as on the week proposal. Nothing is saved.")}</span>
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
          />
          {result?.proposal?.notes.length ? (
            <GlassCard padding="md" className="flex min-w-0 flex-col gap-1">
              <b className="g-small">{t('Notes')}</b>
              {result.proposal.notes.map((line) => <span key={line} className="g-small text-g-text-2">{line}</span>)}
            </GlassCard>
          ) : null}
        </>
      )}
    </section>
  );
}

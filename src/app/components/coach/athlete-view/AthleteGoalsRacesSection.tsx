import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Flag, Plus } from 'lucide-react';
import type { GoalItemDto } from '../../../api/goals';
import type { Athlete, AthleteGroup } from '../../../api/planning-contracts';
import type { CalendarEvent } from '../../../api/range-events-contracts';
import { t } from '../../../i18n/i18n.ts';
import {
  describeGoalFacts,
  goalHorizon,
  goalPriorityHint,
  goalPriorityTone,
  goalSpanDays,
  normalizeGoalPriority,
  pickNearestGoal,
  sortGoalsForTimeline,
} from '../../../utils/goalsTimeline';
import { mapPaceTableForDisplay } from '../../../utils/trainingProfile';
import { CalendarEventChip } from '../../calendar-events/CalendarEventChip';
import { CalendarEventDialog } from '../../calendar-events/CalendarEventDialog';
import { upcomingEvents } from '../../calendar-events/calendar-events';
import { GlassCard, GlassLoadingState, ToneBadge } from '../../glass';
import { GoalRow, useGoalsState } from '../../goals/GoalsTimelineCard';

type Props = {
  athlete: Athlete;
  groups: ReadonlyArray<AthleteGroup>;
  events: ReadonlyArray<CalendarEvent>;
  today: string;
  /** "VDOT 48.3" source for the "now" dot; null while unknown. */
  vdot: string | null;
  onSaved: (event: CalendarEvent) => void;
  onDeleted: (eventId: string) => void;
  /** Opens the soonest race the athlete suggested, once (the inbox's "race to approve"). */
  openPendingRace?: boolean;
  onPendingRaceConfirmed?: () => void;
};

/** The nearest goal as the Home horizon line: from the day it was set to the flag. */
function HorizonCard({ goal }: { goal: GoalItemDto | null }) {
  const priority = goal ? normalizeGoalPriority(goal.priority) : null;
  const horizon = goal ? goalHorizon(goal.daysUntil, goalSpanDays(goal)) : null;
  return (
    <GlassCard as="section" padding="md" aria-labelledby="athlete-ahead-title" className="flex min-w-0 flex-col gap-3" data-testid="athlete-ahead-card">
      <h2 className="g-label m-0" id="athlete-ahead-title">{t("What's ahead")}</h2>
      {goal && horizon && priority ? (
        <>
          <div className="flex min-w-0 items-center justify-between gap-3">
            <p className="g-h3 m-0 flex min-w-0 items-center gap-2">
              <span className="min-w-0 break-words" dir="auto">{goal.name}</span>
              <ToneBadge tone={goalPriorityTone(priority)} title={goalPriorityHint(priority)}>{priority}</ToneBadge>
            </p>
            <span className="g-goal-when g-num shrink-0">{horizon.text}</span>
          </div>
          <div
            className="g-horizon"
            data-today={horizon.today ? 'true' : undefined}
            data-days={horizon.days ? 'true' : undefined}
            style={{ '--p': horizon.progress.toFixed(4) } as CSSProperties}
            aria-hidden="true"
          >
            <span className="g-horizon-rail" />
            <span className="g-horizon-done" />
            {horizon.ticks.map((tick) => (
              <i key={tick.at} className="g-horizon-tick" data-passed={tick.passed ? 'true' : undefined} style={{ '--t': tick.at.toFixed(4) } as CSSProperties} />
            ))}
            <span className="g-horizon-me" />
            <span className="g-horizon-flag"><Flag className="h-[17px] w-[17px]" /></span>
          </div>
          <p className="g-goal-facts m-0">
            {describeGoalFacts(goal).map((fact, index) => (
              <span key={index}>{index > 0 ? <span className="g-muted" aria-hidden="true"> · </span> : null}<bdi>{fact}</bdi></span>
            ))}
          </p>
          {goal.status === 'suggested' ? <p className="m-0 t-small g-muted">{t('waiting for the coach to confirm')}</p> : null}
        </>
      ) : (
        <p className="g-small g-muted m-0">{t('No upcoming race.')}</p>
      )}
    </GlassCard>
  );
}

/**
 * Goals and races in one card (it was three: the goal summary, the goals timeline and the races card):
 * a "now" dot with the VDOT, the coming races and goals in date order with A/B/C, date, days left, goal time and
 * target pace, and "+ race". A race opens its edit sheet; notes and away spans stay reachable below.
 */
export function AthleteGoalsRacesSection({ athlete, groups, events, today, vdot, onSaved, onDeleted, openPendingRace, onPendingRaceConfirmed }: Props) {
  const reloadKey = events.map((event) => `${event.eventId}|${event.date}|${event.racePriority ?? ''}|${event.goalTime ?? ''}|${event.distanceKm ?? ''}|${event.status}`).join(',');
  const state = useGoalsState({ role: 'coach', athleteId: athlete.athleteId }, reloadKey);
  const [dialog, setDialog] = useState<{ event: CalendarEvent | null; pending?: boolean } | null>(null);
  const openedPending = useRef(false);

  // One waiting race opens by itself; with several the coach picks from the list, so none is forced first.
  const pendingRaces = openPendingRace
    ? events.filter((event) => event.type === 'race' && event.status === 'suggested' && event.date >= today)
    : [];
  const pendingRace = pendingRaces.length === 1 ? pendingRaces[0] : null;
  useEffect(() => {
    if (!pendingRace || openedPending.current) return;
    openedPending.current = true;
    setDialog({ event: pendingRace, pending: true });
  }, [pendingRace]);
  const severalPending = pendingRaces.length > 1;
  useEffect(() => {
    if (!severalPending || openedPending.current) return;
    openedPending.current = true;
    document.querySelector('[data-testid="athlete-goals-races"]')?.scrollIntoView({ block: 'center' });
  }, [severalPending]);

  const all = state.status === 'ready' ? sortGoalsForTimeline(state.data.items) : [];
  const ahead = all.filter((item) => !item.isPast);
  const past = all.filter((item) => item.isPast);
  const goalA = state.status === 'ready' ? state.data.goalA : null;
  const paceRows = goalA ? mapPaceTableForDisplay({ paceTable: goalA.paceTable }) : [];
  const nearest = state.status === 'ready' ? pickNearestGoal(state.data.items) : null;
  const otherEvents = upcomingEvents(events.filter((event) => event.type !== 'race'), today, 8);
  const athleteGroups = groups.filter((group) => group.memberAthleteIds.includes(athlete.athleteId));
  const eventFor = (item: GoalItemDto) => (item.source === 'calendar_race' ? events.find((event) => event.eventId === item.goalId) ?? null : null);

  const row = (item: GoalItemDto) => {
    const event = eventFor(item);
    return <GoalRow key={item.goalId} item={item} isGoalA={goalA?.goalId === item.goalId} onOpen={event ? () => setDialog({ event }) : undefined} />;
  };

  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-4" data-testid="athlete-goals-section">
      <div className="order-last min-w-0 lg:order-none">
        <GlassCard as="section" padding="md" aria-labelledby="athlete-goals-races-title" className="flex min-w-0 flex-col gap-3" data-testid="athlete-goals-races">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 className="g-label m-0" id="athlete-goals-races-title">{t('Goals and races')}</h2>
            <button type="button" className="g-btn g-btn-sm" onClick={() => setDialog({ event: null })} data-testid="add-race">
              <Plus aria-hidden="true" />
              {t('Add race')}
            </button>
          </div>

          <div className="flex min-w-0 items-center gap-3" data-testid="goals-now">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center" aria-hidden="true">
              <span className="h-3 w-3 rounded-full" style={{ background: 'var(--g-grad)' }} />
            </span>
            <span className="t-body font-semibold text-g-text">{t('Now')}</span>
            {vdot ? <span className="g-num g-small g-sub" dir="ltr">VDOT {vdot}</span> : null}
          </div>

          {state.status === 'loading' ? <GlassLoadingState label={t('Loading goals...')} variant="inline" /> : null}
          {state.status === 'error' ? <p className="g-small g-warn m-0" role="alert">{state.message}</p> : null}
          {state.status === 'ready' && ahead.length === 0 ? (
            <p className="g-small g-muted m-0">{t('No goals yet. Add a race with its date, distance and target time.')}</p>
          ) : null}
          {ahead.length > 0 ? <ol className="m-0 flex min-w-0 list-none flex-col p-0" data-testid="goals-timeline">{ahead.map(row)}</ol> : null}

          {past.length > 0 ? (
            <details className="min-w-0">
              <summary className="g-small inline-flex min-h-11 cursor-pointer items-center text-g-text-2">{t('Past races ({count})', { count: past.length })}</summary>
              <ol className="m-0 mt-2 flex min-w-0 list-none flex-col p-0">{past.map(row)}</ol>
            </details>
          ) : null}

          {paceRows.length > 0 ? (
            <details className="min-w-0" data-testid="goal-a-paces">
              <summary className="g-small inline-flex min-h-11 cursor-pointer items-center text-g-text">{t('Training paces for goal A')}</summary>
              <p className="g-small g-muted mt-2">{t('For information only. Your current paces do not change.')}</p>
              <ul className="g-small m-0 mt-2 flex list-none flex-col gap-2 p-0">
                {paceRows.map((paceRow) => (
                  <li key={paceRow.code} className="flex min-w-0 items-center justify-between gap-3">
                    <span className="min-w-0 break-words">{paceRow.name}</span>
                    <span dir="ltr" className="g-num shrink-0">{paceRow.pace}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          {otherEvents.length > 0 ? (
            <ul className="m-0 flex min-w-0 list-none flex-col gap-1.5 border-t border-[var(--g-hair-soft)] p-0 pt-3" aria-label={t('Notes and unavailable days')}>
              {otherEvents.map((event) => (
                <li key={event.eventId} className="flex min-w-0 items-center gap-2">
                  <CalendarEventChip event={event} today={today} onClick={(clicked) => setDialog({ event: clicked })} />
                </li>
              ))}
            </ul>
          ) : null}
        </GlassCard>
      </div>
      <HorizonCard goal={nearest} />

      <CalendarEventDialog
        open={dialog !== null}
        onOpenChange={(open) => { if (!open) setDialog(null); }}
        mode="coach"
        event={dialog?.event ?? null}
        initialDate=""
        initialAthleteId={athlete.athleteId}
        athletes={[athlete]}
        existingEvents={events}
        groups={athleteGroups}
        onSaved={(saved) => {
          onSaved(saved);
          if (dialog?.pending && saved.status === 'confirmed') onPendingRaceConfirmed?.();
        }}
        onDeleted={onDeleted}
      />
    </div>
  );
}

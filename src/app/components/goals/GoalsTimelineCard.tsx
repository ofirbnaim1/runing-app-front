import { useEffect, useState, type ReactNode } from 'react';
import { Flag } from 'lucide-react';
import { fetchCoachAthleteGoals, fetchMyGoals, type GoalItemDto, type GoalsResponseDto } from '../../api/goals';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { describeGoalCountdown, describeGoalFacts, goalPriorityHint, goalPriorityTone, normalizeGoalPriority, sortGoalsForTimeline } from '../../utils/goalsTimeline';
import { mapPaceTableForDisplay } from '../../utils/trainingProfile';
import { CardHeader, GlassCard, GlassLoadingState, ToneBadge } from '../glass';

type GoalsSource = { role: 'athlete' } | { role: 'coach'; athleteId: string };

type State =
  | { status: 'loading' }
  | { status: 'ready'; data: GoalsResponseDto }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

/**
 * The athlete's goals as a timeline (A, B, C races with date, distance and target time). Goal A drives
 * the paces: its pace table is shown as information and never replaces the athlete's real paces.
 * The card action (Edit) sits at the end of the card's last line, not on a row of its own.
 */
/** The goals of one athlete (or of the signed-in athlete), loaded once; shared by the timeline cards. */
export function useGoalsState(source: GoalsSource, reloadKey: number | string = 0): State {
  const [state, setState] = useState<State>({ status: 'loading' });
  const role = source.role;
  const athleteId = source.role === 'coach' ? source.athleteId : '';

  useEffect(() => {
    let cancelled = false;
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    (role === 'coach' ? fetchCoachAthleteGoals(athleteId) : fetchMyGoals())
      .then((data) => { if (!cancelled) setState({ status: 'ready', data: { items: data.items ?? [], goalA: data.goalA ?? null } }); })
      .catch((error) => {
        if (cancelled) return;
        const status = (error as { response?: { status?: number } } | null)?.response?.status;
        setState(status === 404 || status === 501 ? { status: 'unavailable' } : { status: 'error', message: toApiError(error).message });
      });
    return () => { cancelled = true; };
  }, [role, athleteId, reloadKey]);
  return state;
}

export type GoalsState = State;

export function GoalsTimelineCard({ source, reloadKey = 0, action, titleClassName = 'g-label' }: { source: GoalsSource; reloadKey?: number | string; action?: ReactNode; titleClassName?: string }) {
  const state = useGoalsState(source, reloadKey);

  if (state.status === 'unavailable') return null;
  const items = state.status === 'ready' ? sortGoalsForTimeline(state.data.items) : [];
  const goalA = state.status === 'ready' ? state.data.goalA : null;
  const paceRows = goalA ? mapPaceTableForDisplay({ paceTable: goalA.paceTable }) : [];

  return (
    <GlassCard as="section" aria-labelledby="goals-title" padding="md" className="flex min-w-0 flex-col gap-3" data-testid="goals-timeline-card">
      <CardHeader id="goals-title" title={t('Goals')} titleClassName={titleClassName} />
      {state.status === 'loading' ? <GlassLoadingState label={t('Loading goals...')} variant="inline" /> : null}
      {state.status === 'error' ? <p className="g-small g-warn m-0" role="alert">{state.message}</p> : null}
      {state.status === 'ready' && items.length === 0 ? (
        <InlineAction action={action}>
          <p className="g-small g-muted m-0">{t('No goals yet. Add a race with its date, distance and target time.')}</p>
        </InlineAction>
      ) : null}
      {items.length > 0 ? (
        <ol className="m-0 flex min-w-0 list-none flex-col p-0" data-testid="goals-timeline">
          {items.map((item, index) => (
            <GoalRow key={item.goalId} item={item} isGoalA={goalA?.goalId === item.goalId} showPriorityHint={false} action={index === items.length - 1 ? action : undefined} />
          ))}
        </ol>
      ) : null}
      {paceRows.length > 0 ? (
        <details className="min-w-0" data-testid="goal-a-paces">
          <summary className="g-small cursor-pointer text-g-text">{t('Training paces for goal A')}</summary>
          <p className="g-small g-muted mt-2">{t('For information only. Your current paces do not change.')}</p>
          <ul className="g-small m-0 mt-2 flex list-none flex-col gap-2 p-0">
            {paceRows.map((row) => (
              <li key={row.code} className="flex min-w-0 items-center justify-between gap-3">
                <span className="min-w-0 break-words">{row.name}</span>
                <span dir="ltr" className="g-num shrink-0">{row.pace}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {action && state.status !== 'ready' ? <div className="-mb-3 -mt-2 flex justify-end">{action}</div> : null}
    </GlassCard>
  );
}

/** A card's last line with the card action at its far end, on the same line. */
function InlineAction({ action, children }: { action?: ReactNode; children: ReactNode }) {
  if (!action) return <>{children}</>;
  return (
    <div className="flex min-w-0 items-center justify-between gap-3">
      <div className="min-w-0">{children}</div>
      {/* The 44px touch target overlaps the padding instead of making the line taller. */}
      <span className="-my-3 flex shrink-0">{action}</span>
    </div>
  );
}

// showPriorityHint: the "Main goal / Important race / Training race" line. The athlete's main goals card
// leaves it out (owner, 2026-11-28); the goals list sheet and the coach view keep it.
export function GoalRow({ item, isGoalA, action, onOpen, showPriorityHint = true }: { item: GoalItemDto; isGoalA: boolean; action?: ReactNode; onOpen?: (item: GoalItemDto) => void; showPriorityHint?: boolean }) {
  const priority = normalizeGoalPriority(item.priority);
  const facts = describeGoalFacts(item);
  return (
    <li className={`relative flex min-w-0 gap-3 pb-4 last:pb-0 ${item.isPast ? 'opacity-60' : ''}`} data-priority={priority}>
      <div className="flex shrink-0 flex-col items-center">
        <span className={`flex h-8 w-8 items-center justify-center rounded-full border border-g-hair bg-white/[0.06] ${isGoalA ? 'text-g-accent' : 'text-g-text-2'}`} aria-hidden="true">
          <Flag className="h-4 w-4" />
        </span>
        <span className="mt-1 w-px flex-1 bg-[var(--g-hair)]" aria-hidden="true" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <ToneBadge tone={goalPriorityTone(priority)}>{priority}</ToneBadge>
          {onOpen ? (
            <button type="button" className="min-w-0 break-words border-0 bg-transparent p-0 text-start text-sm font-semibold text-g-text underline-offset-2 hover:underline" onClick={() => onOpen(item)} data-testid="goal-row-open">{item.name}</button>
          ) : (
            <span className="min-w-0 break-words text-sm font-semibold text-g-text">{item.name}</span>
          )}
        </div>
        <span className="g-small g-muted break-words">{[...(showPriorityHint ? [goalPriorityHint(priority)] : []), ...facts].join(' · ')}</span>
        <InlineAction action={action}>
          <span className="g-small g-sub">{describeGoalCountdown(item.daysUntil)}</span>
          {item.status === 'suggested' ? <span className="g-small g-muted block">{t('waiting for the coach to confirm')}</span> : null}
        </InlineAction>
      </div>
    </li>
  );
}

import { useEffect, useState } from 'react';
import { ChevronRight, Lock, Plus } from 'lucide-react';
import { fetchMyGoals, type GoalItemDto } from '../../api/goals';
import { listAthleteCalendarEvents } from '../../api/range-events';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { describeGoalFacts, goalPriorityHint, goalPriorityTone, normalizeGoalPriority, sortGoalsForTimeline } from '../../utils/goalsTimeline';
import { BottomSheet, GlassLoadingState, GroupedSection, ToneBadge } from '../glass';
import { PlanningNotice } from '../planning/WorkoutStructureBar';

// The athlete's "Edit goals" sheet: every goal as a row that opens its edit sheet, and "Add goal" at the end.
// A goal the coach set (or the old profile goal) is shown locked; only the coach can change it.

type State = { status: 'loading' } | { status: 'ready'; items: GoalItemDto[] } | { status: 'error'; message: string };

export type GoalsManageSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reloadKey?: number;
  onEdit: (event: CalendarEvent) => void;
  onAdd: () => void;
};

const editable = (item: GoalItemDto) => item.canEdit && item.source === 'calendar_race';

export function GoalsManageSheet({ open, onOpenChange, reloadKey = 0, onEdit, onAdd }: GoalsManageSheetProps) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError('');
    setOpening('');
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    fetchMyGoals()
      .then((data) => { if (!cancelled) setState({ status: 'ready', items: sortGoalsForTimeline(data.items ?? []) }); })
      .catch((err) => { if (!cancelled) setState({ status: 'error', message: toApiError(err).message }); });
    return () => { cancelled = true; };
  }, [open, reloadKey]);

  // The goal list has no notes or status: the edit sheet gets the full race from the calendar.
  const openGoal = async (item: GoalItemDto) => {
    if (opening) return;
    setOpening(item.goalId);
    setError('');
    try {
      const events = await listAthleteCalendarEvents({ from: item.date, to: item.date });
      const event = events.find((candidate) => candidate.eventId === item.goalId);
      if (!event) throw new Error(t('This goal could not be opened. Try again.'));
      onEdit(event);
    } catch (err) {
      setError(err instanceof Error && !('response' in err) ? err.message : toApiError(err).message);
    } finally {
      setOpening('');
    }
  };

  const items = state.status === 'ready' ? state.items : [];

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('Edit goals')}
      description={t('Tap a goal to change its name, date, distance, goal time or priority.')}
      size="md"
      data-testid="goals-manage-sheet"
    >
      <div className="g-glist-stack">
        {state.status === 'loading' ? <GlassLoadingState label={t('Loading goals...')} variant="inline" /> : null}
        {state.status === 'error' ? <PlanningNotice tone="error">{state.message}</PlanningNotice> : null}
        {state.status === 'ready' && items.length === 0 ? (
          <p className="g-small g-muted m-0">{t('No goals yet. Add a race with its date, distance and target time.')}</p>
        ) : null}
        {items.length > 0 ? (
          <GroupedSection title={t('My goals')}>
            {items.map((item) => <GoalManageRow key={item.goalId} item={item} busy={opening === item.goalId} onOpen={() => void openGoal(item)} />)}
          </GroupedSection>
        ) : null}
        <GroupedSection>
          <div className="g-glist-item">
            <button type="button" className="g-glist-row text-g-accent" onClick={onAdd} data-testid="goals-manage-add">
              <span className="g-glist-label text-g-accent">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('Add goal')}
              </span>
            </button>
          </div>
        </GroupedSection>
        {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
      </div>
    </BottomSheet>
  );
}

function GoalManageRow({ item, busy, onOpen }: { item: GoalItemDto; busy: boolean; onOpen: () => void }) {
  const priority = normalizeGoalPriority(item.priority);
  const facts = [goalPriorityHint(priority), ...describeGoalFacts(item)].join(' · ');
  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="g-glist-label">
          <ToneBadge tone={goalPriorityTone(priority)} title={goalPriorityHint(priority)}>{priority}</ToneBadge>
          <span className="min-w-0 break-words font-semibold">{item.name}</span>
        </span>
        <span className="g-small g-muted break-words">{facts}</span>
        {item.status === 'suggested' ? <span className="g-small g-muted">{t('waiting for the coach to confirm')}</span> : null}
        {!editable(item) ? <span className="g-small g-muted">{t('Only your coach can change this goal')}</span> : null}
      </span>
      <span className="g-glist-value">
        {busy ? <span className="g-glist-hint">{t('Opening...')}</span> : null}
        {editable(item)
          ? <ChevronRight className="g-glist-chev rtl:rotate-180" aria-hidden="true" />
          : <Lock className="g-glist-chev" aria-hidden="true" />}
      </span>
    </>
  );
  if (!editable(item)) {
    return (
      <div className={`g-glist-item ${item.isPast ? 'opacity-60' : ''}`} data-testid="goals-manage-row">
        <div className="g-glist-row g-glist-row-input">{content}</div>
      </div>
    );
  }
  return (
    <div className={`g-glist-item ${item.isPast ? 'opacity-60' : ''}`} data-testid="goals-manage-row">
      <button type="button" className="g-glist-row" onClick={onOpen} disabled={busy}>
        {content}
      </button>
    </div>
  );
}

import { AlertTriangle, Check, CloudUpload, History } from 'lucide-react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { t, tk } from '../../i18n/i18n.ts';
import { DropdownMenuItem } from '../ui/dropdown-menu';
import { canToggleKeySession, getKeySessionMenuLabel, isKeySession } from '../planning/key-session';
import { availableBoardActions, type BoardMenuAction } from './board-actions';
import { todayIsoDate } from '../planning/assignment-board';
import { isAwaitingReview, isPendingId, type BoardChipTone } from './board-grid';
import type { WeekEcho, WeekShadow } from './board-batch';
import { formatDayLabel } from '../planning/schedule-weeks';

// Shared by the desktop chip and the phone day rows: tone colours, the action menu, the Garmin mark and the
// "waiting for review" dot.

export const TONE_DOT: Record<BoardChipTone, string> = {
  actual: 'bg-actual',
  partial: 'bg-partial',
  missed: 'bg-missed',
  planned: 'bg-planned',
  neutral: 'bg-g-muted',
};

export const TONE_TEXT: Record<BoardChipTone, string> = {
  actual: 'text-actual',
  partial: 'text-partial',
  missed: 'text-missed',
  planned: 'text-g-text-2',
  neutral: 'text-g-muted',
};

const ACTION_LABELS: Record<BoardMenuAction, string> = {
  open: tk('Workout details'),
  replace: tk('Replace'),
  move: tk('Move to another date'),
  duplicate: tk('Duplicate'),
  draft: tk('Back to draft (off Garmin)'),
  remove: tk('Remove'),
};

/** The items of a workout's menu: open, replace, move, duplicate, remove, key session, show in list. */
export function ChipMenuItems({
  assignment,
  pending,
  onAction,
  onToggleKey,
  onShowInList,
}: {
  assignment: AssignedWorkout;
  pending: boolean;
  onAction: (action: BoardMenuAction) => void;
  onToggleKey: () => void;
  onShowInList: () => void;
}) {
  const actions = availableBoardActions(assignment, pending, todayIsoDate());
  const canToggleKey = !pending && canToggleKeySession(assignment);
  return (
    <>
      {actions.map((action) => (
        <DropdownMenuItem
          key={action}
          className={action === 'remove' ? 'text-missed focus:text-missed' : undefined}
          onClick={() => onAction(action)}
        >
          {t(ACTION_LABELS[action])}
        </DropdownMenuItem>
      ))}
      {canToggleKey ? (
        <DropdownMenuItem onClick={onToggleKey}>{getKeySessionMenuLabel(isKeySession(assignment))}</DropdownMenuItem>
      ) : null}
      <DropdownMenuItem onClick={onShowInList}>{t('Show in list')}</DropdownMenuItem>
    </>
  );
}

/** Garmin delivery of a board chip: waiting to be sent, on Garmin, or failed. Nothing for cancelled or finished ones. */
export function GarminChipMark({ assignment }: { assignment: AssignedWorkout }) {
  if ((assignment.status ?? 'assigned') !== 'assigned' || isPendingId(assignment.assignedWorkoutId)) return null;
  if (assignment.deliveryStatus === 'not_sent') {
    // A draft: athletes on Garmin do not see it until it is sent.
    const label = t('Draft · the athlete sees it once it is sent to Garmin');
    return (
      <span role="img" aria-label={label} title={label} data-garmin-mark="not_sent" className="inline-flex shrink-0">
        <CloudUpload className="h-3.5 w-3.5 text-g-muted" aria-hidden />
      </span>
    );
  }
  if (assignment.deliveryStatus === 'failed') {
    return <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-missed" aria-label={t('Sending to Garmin failed')} data-garmin-mark="failed" />;
  }
  if (assignment.deliveryStatus === 'sent') {
    return <Check className="h-3.5 w-3.5 shrink-0 text-actual" aria-label={t('Sent to Garmin')} data-garmin-mark="sent" />;
  }
  return null;
}

export function ReviewPendingMark({ assignment }: { assignment: AssignedWorkout }) {
  if (!isAwaitingReview(assignment)) return null;
  return (
    <span
      role="img"
      className="ms-auto inline-block h-2 w-2 shrink-0 rounded-full bg-g-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--g-accent)_22%,transparent)]"
      aria-label={t('Waiting for review')}
      title={t('Waiting for review')}
      data-review-pending="true"
    />
  );
}

/** Last week's Library workout in a free cell, dashed: one tap (or click) schedules it. The phone and the computer share it. */
export function LastWeekEchoChip({ item, athleteName, onPlace }: { item: WeekEcho; athleteName: string; onPlace: () => void }) {
  return (
    <button
      type="button"
      className="flex min-h-11 w-full min-w-0 flex-col items-start gap-0.5 rounded-g-sm border border-dashed border-g-hair-strong px-2 py-1.5 text-start opacity-75 transition-opacity hover:border-g-accent hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-accent"
      aria-label={t('Like last week: {name}. Schedule for {athlete} on {day}', { name: item.name, athlete: athleteName, day: formatDayLabel(item.date) })}
      title={t('Like last week. Click to schedule')}
      data-testid="board-echo-chip"
      onClick={onPlace}
    >
      <span className="line-clamp-2 min-w-0 break-words t-small font-semibold leading-tight text-g-muted">{item.name}</span>
      <span className="inline-flex min-w-0 items-center gap-1 t-caption g-muted">
        <History className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{t('Like last week')}</span>
      </span>
    </button>
  );
}

/** Last week's key/Library sessions on this weekday, dashed and read-only: the week at a glance against the last one. */
export function LastWeekShadows({ items }: { items: readonly WeekShadow[] | undefined }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-0.5" data-testid="board-last-week">
      {items.map((item) => (
        <span
          key={item.id}
          className="inline-flex min-w-0 items-center gap-1 rounded-g-sm border border-dashed border-g-hair-strong px-1.5 py-0.5 t-caption text-g-muted opacity-80"
          title={t('Last week: {name}', { name: item.name })}
          aria-label={t('Last week: {name}', { name: item.name })}
        >
          <History className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="truncate" dir="auto">{item.name}</span>
        </span>
      ))}
    </div>
  );
}

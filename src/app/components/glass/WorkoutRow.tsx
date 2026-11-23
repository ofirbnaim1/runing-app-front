import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '../ui/utils';
import type { ExecutionStatus } from '../../api/execution-status';
import { StatusChip } from './StatusChip';
import { getStatusChipSpec, getWorkoutRowName, shouldShowRowChip } from './status-chip.ts';

export type WorkoutRowProps = {
  status: ExecutionStatus;
  /** The workout's own name. Leave empty for an unscheduled run: the row then reads "Unplanned". */
  name?: string | null;
  /** Ready-made numbers, e.g. "8.2 km", "48:10", "5:52/km". Empty ones are skipped. */
  distanceText?: string | null;
  durationText?: string | null;
  paceText?: string | null;
  /** Extra line content after the numbers, e.g. the date. */
  meta?: ReactNode;
  /** Replaces the default status chip (e.g. a "Race" chip). Pass null to hide the chip. */
  chip?: ReactNode;
  /** Whole row is a link. */
  to?: string;
  /** Whole row is a button. Ignored when `to` is set. */
  onClick?: () => void;
  /** Something at the end of the row, e.g. a menu button (not inside the link/button). */
  trailing?: ReactNode;
  /** Show `meta` (e.g. the day) before the numbers instead of after them. */
  metaFirst?: boolean;
  className?: string;
};

/**
 * One workout line, everywhere: status dot, name (or "Unplanned"), distance / time / pace, chip.
 * With `to` or `onClick` the whole row is the hit area (hover background, 56px tall).
 */
export function WorkoutRow({ status, name, distanceText, durationText, paceText, meta, chip, to, onClick, trailing, metaFirst, className }: WorkoutRowProps) {
  const spec = getStatusChipSpec(status);
  // Each number keeps its name, so a screen can lay them out in columns (the computer's recent runs).
  const numbers = ([['distance', distanceText], ['duration', durationText], ['pace', paceText]] as const)
    .filter((entry): entry is readonly ['distance' | 'duration' | 'pace', string] => Boolean(entry[1] && entry[1].trim()));
  const showChip = chip === undefined ? shouldShowRowChip(name, status) : chip !== null;

  const content = (
    <>
      <span aria-hidden="true" className={cn('g-workout-row-dot', spec.dotClass, status === 'planned' && 'bg-transparent ring-2 ring-inset ring-[var(--g-status-planned)]')} />
      <span className="g-workout-row-main">
        <p className="g-workout-row-name">{getWorkoutRowName(name, status)}</p>
        {numbers.length > 0 || meta ? (
          <p className="g-workout-row-meta">
            {metaFirst && meta ? <span data-part="meta">{meta}</span> : null}
            {numbers.map(([part, value]) => <span key={part} className="g-num" data-part={part}>{value}</span>)}
            {!metaFirst && meta ? <span data-part="meta">{meta}</span> : null}
          </p>
        ) : null}
      </span>
      {showChip ? <span className="g-workout-row-chip">{chip ?? <StatusChip status={status} />}</span> : null}
    </>
  );

  const rowClass = cn('g-workout-row', className);
  const row = to
    ? <Link to={to} className={rowClass} data-glass="workout-row" data-status={status}>{content}</Link>
    : onClick
      ? <button type="button" onClick={onClick} className={cn(rowClass, 'w-full text-start')} data-glass="workout-row" data-status={status}>{content}</button>
      : <div className={rowClass} data-glass="workout-row" data-status={status}>{content}</div>;

  if (!trailing) return row;
  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="min-w-0 flex-1">{row}</div>
      {trailing}
    </div>
  );
}

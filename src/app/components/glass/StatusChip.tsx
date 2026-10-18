import { cn } from '../ui/utils';
import type { ExecutionStatus } from '../../api/execution-status';
import { getStatusChipSpec } from './status-chip.ts';

export type StatusChipProps = {
  status: ExecutionStatus;
  /** Replaces the word, e.g. "5 of 6 reps". The colour still follows the status. */
  label?: string | null;
  /** Hide the dot (rare). */
  plain?: boolean;
  className?: string;
};

/**
 * The one status chip: Done / Partial / Missed / Planned / Unplanned (בוצע / חלקי / לא בוצע / מתוכנן / לא מתוכנן).
 * Colour is by meaning from statusTone.ts; the word always travels with it.
 */
export function StatusChip({ status, label, plain = false, className }: StatusChipProps) {
  const spec = getStatusChipSpec(status);
  return (
    <span className={cn('g-badge', spec.badgeClass, plain && 'g-badge-plain', className)} data-status={status} data-glass="status-chip">
      {label?.trim() ? label.trim() : spec.label}
    </span>
  );
}

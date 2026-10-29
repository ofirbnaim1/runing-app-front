import type { ReactNode } from 'react';
import type { ExecutionStatus } from '../../api/execution-status';
import { getExecutionStatusLabel, getTagStatus } from '../../api/execution-status.ts';
import { cn } from '../ui/utils';
import { getBadgeToneClass, getExecutionStatusTone, type GlassTone } from './glass-utils.ts';

export type ToneBadgeProps = {
  tone?: GlassTone;
  children: ReactNode;
  /** Hide the glowing dot. */
  plain?: boolean;
  className?: string;
  title?: string;
};

/** Pill badge in a Glass tone, e.g. "Synced", "Tomorrow · 06:30", "Reconnect". */
export function ToneBadge({ tone = 'neutral', children, plain = false, className, title }: ToneBadgeProps) {
  return (
    <span className={cn('g-badge', getBadgeToneClass(tone), plain && 'g-badge-plain', className)} title={title}>
      {children}
    </span>
  );
}

export type StatusBadgeProps = {
  status: ExecutionStatus;
  /** Replaces the default label, e.g. "Done" or "5 of 6 reps". The colour still follows the status. */
  label?: string | null;
  className?: string;
};

/** Badge for a backend `executionStatus` (completed / partial / missed / planned / unplanned / cancelled). */
export function StatusBadge({ status: rawStatus, label, className }: StatusBadgeProps) {
  const status = getTagStatus(rawStatus);
  return (
    <span className={cn('g-badge', getBadgeToneClass(getExecutionStatusTone(status)), className)} data-status={status}>
      {getExecutionStatusLabel(status, label)}
    </span>
  );
}

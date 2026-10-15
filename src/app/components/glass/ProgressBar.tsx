import type { ReactNode } from 'react';
import { cn } from '../ui/utils';
import { toPercent } from './glass-utils.ts';

/** `actual` is the orchid data series (km run); use good / partial / bad for a status. */
export type ProgressTone = 'accent' | 'planned' | 'actual' | 'partial' | 'missed' | 'good' | 'bad';

export type ProgressBarProps = {
  value: number | null | undefined;
  max?: number;
  tone?: ProgressTone;
  /** Optional row above the bar: label on the left, valueLabel on the right. */
  label?: ReactNode;
  valueLabel?: ReactNode;
  /** Accessible name when there is no visible text label. */
  ariaLabel?: string;
  className?: string;
};

export function ProgressBar({ value, max = 100, tone = 'accent', label, valueLabel, ariaLabel, className }: ProgressBarProps) {
  const percent = toPercent(value, max);
  const accessibleName = ariaLabel ?? (typeof label === 'string' ? label : undefined);

  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)} data-glass="progress">
      {label || valueLabel ? (
        <div className="g-small flex min-w-0 items-center justify-between gap-3">
          <span className="g-sub truncate">{label}</span>
          {valueLabel ? <span className="g-num shrink-0">{valueLabel}</span> : null}
        </div>
      ) : null}
      <div
        className={cn('g-progress', tone !== 'accent' && `g-progress-${tone}`)}
        role="progressbar"
        aria-label={accessibleName}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import { cn } from '../ui/utils';

export type KeyValueRowProps = {
  label: ReactNode;
  value: ReactNode;
  /** Muted text after the value, e.g. a unit or "vs plan". */
  hint?: ReactNode;
  /** Leading coloured dot, e.g. "var(--g-planned)" or a zone colour. */
  dotColor?: string;
  /** Value colour role. */
  tone?: 'default' | 'positive' | 'negative' | 'warning' | 'muted' | 'good' | 'partial' | 'bad';
  className?: string;
};

const TONE_CLASS = {
  default: '',
  positive: 'g-tone-good',
  negative: 'g-tone-bad',
  warning: 'g-tone-partial',
  muted: 'g-muted',
  good: 'g-tone-good',
  partial: 'g-tone-partial',
  bad: 'g-tone-bad',
} as const;

/** One "label ........ value" row for legends, summaries and detail lists. */
export function KeyValueRow({ label, value, hint, dotColor, tone = 'default', className }: KeyValueRowProps) {
  return (
    <div className={cn('g-small flex min-w-0 items-center justify-between gap-3', className)} data-glass="key-value">
      <span className="flex min-w-0 items-center gap-2">
        {dotColor ? <span className="g-dot" style={{ background: dotColor }} aria-hidden="true" /> : null}
        <span className="g-sub truncate">{label}</span>
      </span>
      <span className="flex shrink-0 items-baseline gap-1">
        <span className={cn('g-num', TONE_CLASS[tone])}>{value}</span>
        {hint ? <span className="g-muted">{hint}</span> : null}
      </span>
    </div>
  );
}

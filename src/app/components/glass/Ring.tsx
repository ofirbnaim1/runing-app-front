import type { ReactNode } from 'react';
import { cn } from '../ui/utils';
import { computeRingGeometry, ringLabelFontSize } from './glass-utils.ts';

/** `actual` is the orchid data series (km run); use good / partial / bad for a status. */
export type RingTone = 'actual' | 'planned' | 'partial' | 'missed' | 'accent' | 'good' | 'bad';

export type RingProps = {
  value: number | null | undefined;
  /** Default 100, so `value` is a percentage. Use e.g. max={45} with value={24.7} for km. */
  max?: number;
  /** Rendered size in px (default 120). */
  size?: number;
  strokeWidth?: number;
  tone?: RingTone;
  /** Big centre text, e.g. "24.7" or "81%". */
  label?: ReactNode;
  /** Small centre text under the label, e.g. "of 45 km". */
  sub?: ReactNode;
  /** Required text alternative, e.g. "24.7 of 45 kilometres, 55 percent". */
  ariaLabel: string;
  className?: string;
};

const TONE_STROKE: Record<RingTone, string> = {
  actual: 'var(--g-actual)',
  planned: 'var(--g-planned)',
  partial: 'var(--g-partial)',
  missed: 'var(--g-missed)',
  accent: 'var(--g-accent)',
  good: 'var(--g-good)',
  bad: 'var(--g-bad)',
};

export function Ring({ value, max = 100, size = 120, strokeWidth = 10, tone = 'actual', label, sub, ariaLabel, className }: RingProps) {
  const geometry = computeRingGeometry({ value, max, size, strokeWidth });
  const labelSize = ringLabelFontSize({ size, strokeWidth, label });
  const innerWidth = Math.max(0, size - 2 * strokeWidth - 12);

  return (
    <div className={cn('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }} data-glass="ring">
      <svg width={size} height={size} viewBox={`0 0 ${geometry.size} ${geometry.size}`} role="img" aria-label={ariaLabel}>
        <circle cx={geometry.center} cy={geometry.center} r={geometry.radius} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth={geometry.strokeWidth} />
        {geometry.fraction > 0 ? (
          <circle
            cx={geometry.center}
            cy={geometry.center}
            r={geometry.radius}
            fill="none"
            stroke={TONE_STROKE[tone]}
            strokeWidth={geometry.strokeWidth}
            strokeLinecap="round"
            strokeDasharray={geometry.dashArray}
            transform={`rotate(-90 ${geometry.center} ${geometry.center})`}
          />
        ) : null}
      </svg>
      {label || sub ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center" aria-hidden="true">
          {label ? <span className="g-num whitespace-nowrap leading-none" style={{ fontSize: labelSize, maxWidth: innerWidth }}>{label}</span> : null}
          {sub ? <span className="g-small g-muted mt-1 leading-tight" style={{ maxWidth: innerWidth, textWrap: 'balance' }}>{sub}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

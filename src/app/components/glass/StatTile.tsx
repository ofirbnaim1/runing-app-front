import type { ReactNode } from 'react';
import { cn } from '../ui/utils';
import type { GlassSurface } from './GlassCard';

export type StatTone = 'default' | 'accent' | 'planned' | 'actual' | 'missed' | 'partial' | 'positive' | 'negative';

export type StatTileProps = {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  /** Line under the value, e.g. "workouts done" or "20.3 km to go". */
  sub?: ReactNode;
  /** Muted hint under the sub line. */
  hint?: ReactNode;
  tone?: StatTone;
  /** md = 26px value (default), lg = 52px light value, sm = 18px. */
  size?: 'sm' | 'md' | 'lg';
  /** Surface; `none` renders without a card so it can sit inside another card. */
  variant?: GlassSurface | 'none';
  icon?: ReactNode;
  className?: string;
};

const TONE_CLASS: Record<StatTone, string> = {
  default: '',
  accent: 'text-g-accent',
  planned: 'text-planned',
  actual: 'text-actual',
  missed: 'text-missed',
  partial: 'text-partial',
  positive: 'g-pos',
  negative: 'g-neg',
};

const SIZE_CLASS = {
  sm: 'text-lg leading-tight',
  md: 'g-mid',
  lg: 'g-big',
} as const;

const SURFACE_CLASS = {
  glass: 'g-glass g-card',
  solid: 'g-solid g-card',
  tile: 'g-tile',
  none: '',
} as const;

export function StatTile({ label, value, unit, sub, hint, tone = 'default', size = 'md', variant = 'tile', icon, className }: StatTileProps) {
  return (
    <div className={cn(SURFACE_CLASS[variant], 'flex min-w-0 flex-col gap-1.5', className)} data-glass="stat-tile">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="g-label truncate">{label}</span>
        {icon ? <span className="shrink-0 text-g-muted [&_svg]:h-4 [&_svg]:w-4" aria-hidden="true">{icon}</span> : null}
      </div>
      <span className={cn('g-num break-words', SIZE_CLASS[size], TONE_CLASS[tone])}>
        {value}
        {unit ? <span className="g-unit">{unit}</span> : null}
      </span>
      {sub ? <span className="g-small g-sub">{sub}</span> : null}
      {hint ? <span className="g-small g-muted">{hint}</span> : null}
    </div>
  );
}

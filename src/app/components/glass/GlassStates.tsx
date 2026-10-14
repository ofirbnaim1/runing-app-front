import type { ReactNode } from 'react';
import { cn } from '../ui/utils';

export type GlassEmptyStateProps = {
  /** A lucide icon element, e.g. <Activity />. */
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Buttons / links, e.g. <button className="g-btn g-btn-accent">Connect Garmin</button>. */
  action?: ReactNode;
  /** Card surface; `none` renders without a card. Default glass. */
  variant?: 'glass' | 'solid' | 'none';
  className?: string;
};

export function GlassEmptyState({ icon, title, description, action, variant = 'glass', className }: GlassEmptyStateProps) {
  return (
    <div
      className={cn(variant === 'glass' && 'g-glass g-card', variant === 'solid' && 'g-solid g-card', 'g-state px-6 py-10', className)}
      data-glass="empty-state"
    >
      {icon ? <span className="g-state-icon" aria-hidden="true">{icon}</span> : null}
      <div className="flex max-w-md flex-col gap-1.5">
        <h3 className="g-h3">{title}</h3>
        {description ? <p className="g-small g-muted m-0">{description}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap items-center justify-center gap-2.5">{action}</div> : null}
    </div>
  );
}

export type GlassLoadingStateProps = {
  label?: string;
  /** block = centred card filling its container (default), inline = small row. */
  variant?: 'block' | 'inline';
  className?: string;
};

function PulseLine() {
  return (
    <div className="loading-pulse-visual" aria-hidden="true">
      <svg className="loading-pulse-svg" viewBox="0 0 120 40" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path className="loading-pulse-baseline" d="M6 24H114" />
        <path className="loading-pulse-line" d="M8 24H26L34 16L41 30L49 12L58 24H69L77 19L84 24H112" />
      </svg>
    </div>
  );
}

export function GlassLoadingState({ label = 'Loading...', variant = 'block', className }: GlassLoadingStateProps) {
  if (variant === 'inline') {
    return (
      <div className={cn('inline-flex items-center gap-2', className)} role="status" aria-live="polite" aria-busy="true" data-glass="loading-state">
        <PulseLine />
        <span className="g-small g-muted">{label}</span>
      </div>
    );
  }

  return (
    <div className={cn('flex w-full flex-1 items-center justify-center py-12', className)} role="status" aria-live="polite" aria-busy="true" data-glass="loading-state">
      <div className="g-glass g-card g-state aspect-square w-full max-w-[9.5rem]">
        <PulseLine />
        <p className="g-small g-sub m-0">{label}</p>
      </div>
    </div>
  );
}

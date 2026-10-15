import type { CSSProperties, ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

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

export function GlassLoadingState({ label, variant = 'block', className }: GlassLoadingStateProps) {
  const text = label ?? t('Loading...');
  if (variant === 'inline') {
    return (
      <div className={cn('inline-flex items-center gap-2', className)} role="status" aria-live="polite" aria-busy="true" data-glass="loading-state">
        <PulseLine />
        <span className="g-small g-muted">{text}</span>
      </div>
    );
  }

  return (
    <div className={cn('flex w-full flex-1 items-center justify-center py-12', className)} role="status" aria-live="polite" aria-busy="true" data-glass="loading-state">
      <div className="g-glass g-card g-state aspect-square w-full max-w-[9.5rem]">
        <PulseLine />
        <p className="g-small g-sub m-0">{text}</p>
      </div>
    </div>
  );
}

export type GlassErrorStateProps = {
  /** Short headline, e.g. "Could not load your runs". */
  title?: ReactNode;
  /** The error text (from toApiError) or a plain explanation. */
  description?: ReactNode;
  /** Refetch. When given, a "Try again" button is shown. */
  onRetry?: () => void;
  retryLabel?: string;
  /** True while the retry is in flight: the button is disabled and says so. */
  retrying?: boolean;
  /** Extra actions next to Try again (e.g. a link back). */
  action?: ReactNode;
  /** glass card (default), solid card, or `inline` for a compact row inside another card. */
  variant?: 'glass' | 'solid' | 'inline';
  className?: string;
};

/** Load failure with a retry. role="alert", so it is announced when it appears. */
export function GlassErrorState({
  title,
  description,
  onRetry,
  retryLabel,
  retrying = false,
  action,
  variant = 'glass',
  className,
}: GlassErrorStateProps) {
  const heading = title ?? t('Something went wrong');
  const retryText = retryLabel ?? t('Try again');
  const retryButton = onRetry ? (
    <button type="button" className={cn('g-btn', variant === 'inline' && 'g-btn-sm')} onClick={onRetry} disabled={retrying} aria-busy={retrying || undefined}>
      <RotateCw aria-hidden="true" className={cn(retrying && 'animate-spin motion-reduce:animate-none')} />
      {retrying ? t('Trying again...') : retryText}
    </button>
  ) : null;

  if (variant === 'inline') {
    return (
      <div className={cn('g-tile flex min-w-0 flex-wrap items-center gap-3', className)} role="alert" data-glass="error-state">
        <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--g-bad)]" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="g-small font-semibold text-g-text">{heading}</span>
          {description ? <span className="g-small g-muted break-words">{description}</span> : null}
        </div>
        {retryButton}
        {action}
      </div>
    );
  }

  return (
    <div
      className={cn(variant === 'glass' ? 'g-glass g-card' : 'g-solid g-card', 'g-state px-6 py-10', className)}
      role="alert"
      data-glass="error-state"
    >
      <span className="g-state-icon g-state-icon-bad" aria-hidden="true"><AlertTriangle /></span>
      <div className="flex max-w-md flex-col gap-1.5">
        <h3 className="g-h3">{heading}</h3>
        {description ? <p className="g-small g-muted m-0 break-words">{description}</p> : null}
      </div>
      {retryButton || action ? <div className="flex flex-wrap items-center justify-center gap-2.5">{retryButton}{action}</div> : null}
    </div>
  );
}

export type GlassSkeletonProps = {
  /** Height in px or any CSS length (default 16px). */
  height?: number | string;
  width?: number | string;
  /** Rounded pill instead of the tile radius. */
  pill?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** Placeholder block shown while data loads, so no "0.0 km" or "No workouts" flashes first. */
export function GlassSkeleton({ height = 16, width, pill = false, className, style }: GlassSkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cn('g-skeleton', pill && 'g-skeleton-pill', className)}
      style={{ height, width, ...style }}
      data-glass="skeleton"
    />
  );
}

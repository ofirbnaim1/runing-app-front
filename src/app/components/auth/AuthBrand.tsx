import { useRef } from 'react';
import { Link } from 'react-router';
import { cn } from '../ui/utils';
import { useAppName } from '../../useAppName';
import { t } from '../../i18n/i18n.ts';
import { ClubMark } from '../brand/ClubMark';
import { useFitOneLine } from '../brand/FitOneLine';

/** The app logo mark + wordmark used on the signed-out and Garmin screens. */
export function AuthBrand({ to, className, compact = false }: { to?: string; className?: string; compact?: boolean }) {
  const name = useAppName();
  const rowRef = useRef<HTMLSpanElement | null>(null);
  // The club name is always whole and on one line. When it does not fit, the whole row shrinks: the stopwatch is
  // sized in em, so it keeps its proportion to the name instead of towering over a shrunken name.
  useFitOneLine(rowRef, name);
  const content = (
    <span ref={rowRef} className={cn('flex min-w-0 max-w-full items-center gap-[0.6em] whitespace-nowrap', compact ? 'text-lg' : 'text-[clamp(16px,4.6vw,20px)]')}>
      <span className={cn('shrink-0', compact ? 'w-[2.2em]' : 'w-[2.4em]')} aria-hidden="true"><ClubMark /></span>
      <span className="shrink-0 font-semibold tracking-tight text-g-text"><bdi>{name}</bdi></span>
    </span>
  );

  if (to) {
    return (
      <Link to={to} className={cn('inline-flex min-w-0 items-center gap-3 rounded-full no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--g-accent)]', className)} aria-label={t('{app} welcome page', { app: name })}>
        {content}
      </Link>
    );
  }

  return <div className={cn('inline-flex min-w-0 items-center gap-3', className)}>{content}</div>;
}

/** Large hero headline from the login boards. Renders as a paragraph so each screen keeps one h1. */
export function AuthHeadline({ className }: { className?: string }) {
  return (
    <p className={cn('m-0 font-normal leading-[1.02] tracking-[-0.03em] text-g-text', className)}>
      {t('Run the plan.')}
      <br />
      {t('See what really happened.')}
    </p>
  );
}

import { TrendingUp } from 'lucide-react';
import { Link } from 'react-router';
import { cn } from '../ui/utils';
import { useAppName } from '../../useAppName';
import { t } from '../../i18n/i18n.ts';

/** The app logo mark + wordmark used on the signed-out and Garmin screens. */
export function AuthBrand({ to, className }: { to?: string; className?: string }) {
  const name = useAppName();
  const content = (
    <>
      <span
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[var(--g-on-accent)]"
        style={{ background: 'var(--g-grad)', boxShadow: 'var(--g-glow)' }}
        aria-hidden="true"
      >
        <TrendingUp className="h-5 w-5" strokeWidth={2.4} />
      </span>
      <span className="text-xl font-semibold tracking-tight text-g-text">{name}</span>
    </>
  );

  if (to) {
    return (
      <Link to={to} className={cn('inline-flex items-center gap-3 rounded-full no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--g-accent)]', className)} aria-label={t('{app} welcome page', { app: name })}>
        {content}
      </Link>
    );
  }

  return <div className={cn('inline-flex items-center gap-3', className)}>{content}</div>;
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

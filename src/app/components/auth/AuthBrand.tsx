import { Link } from 'react-router';
import { cn } from '../ui/utils';
import { useAppName } from '../../useAppName';
import { t } from '../../i18n/i18n.ts';
import { ClubMark } from '../brand/ClubMark';
import { FitOneLine } from '../brand/FitOneLine';

/** The app logo mark + wordmark used on the signed-out and Garmin screens. */
export function AuthBrand({ to, className }: { to?: string; className?: string }) {
  const name = useAppName();
  const content = (
    <>
      <span className="w-12 shrink-0" aria-hidden="true"><ClubMark /></span>
      {/* The club name is always whole and on one line: on a narrow phone the font shrinks until it fits. */}
      <FitOneLine className="text-[clamp(16px,4.6vw,20px)] font-semibold tracking-tight text-g-text"><bdi>{name}</bdi></FitOneLine>
    </>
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

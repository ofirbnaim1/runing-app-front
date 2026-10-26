import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import {
  resolveBackNavigation,
  type BackNavigationTarget,
} from '../navigation/backNavigation';
import { previousEntryFor, readTrail, resolveBackAction } from '../navigation/historyTrail';
import { t } from '../i18n/i18n.ts';

type PageBackNavigationProps = {
  fallback: BackNavigationTarget;
  allowedOrigins?: BackNavigationTarget[];
  className?: string;
  /** Overrides the default step back, e.g. a page outside the app shell that goes back through plain history. */
  onBack?: () => void;
};

export function PageBackNavigation({ fallback, allowedOrigins = [], className = '', onBack }: PageBackNavigationProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const target = resolveBackNavigation(location.state, fallback, allowedOrigins);
  const accessibleLabel = t('Back to {label}', { label: t(target.label) });

  // Step back through history when the previous entry is the labelled screen (its query string
  // and scroll position come back); otherwise open the target route.
  const goBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    const action = resolveBackAction(target, previousEntryFor(readTrail(), location.key));
    if (action.kind === 'history') {
      navigate(-1);
      return;
    }
    navigate(action.to);
  };

  // -ms-3 puts the arrow on the content edge (under the title's first letter) while the 44px tap area and the
  // hover pill keep their padding; -my-1 lets the title sit close below without shrinking that tap area.
  return (
    <button
      type="button"
      aria-label={accessibleLabel}
      title={accessibleLabel}
      onClick={goBack}
      className={`-my-1 -ms-3 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-g-text-2 transition-colors hover:bg-white/[0.06] hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)] ${className}`}
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0 rtl:rotate-180" />
      <span className="sm:hidden">{t('Back')}</span>
      <span className="hidden sm:inline">{accessibleLabel}</span>
    </button>
  );
}

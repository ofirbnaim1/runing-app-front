import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import {
  resolveBackNavigation,
  type BackNavigationTarget,
} from '../navigation/backNavigation';

type PageBackNavigationProps = {
  fallback: BackNavigationTarget;
  allowedOrigins?: BackNavigationTarget[];
  className?: string;
};

export function PageBackNavigation({ fallback, allowedOrigins = [], className = '' }: PageBackNavigationProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const target = resolveBackNavigation(location.state, fallback, allowedOrigins);
  const accessibleLabel = `Back to ${target.label}`;

  return (
    <button
      type="button"
      aria-label={accessibleLabel}
      title={accessibleLabel}
      onClick={() => navigate(target.to)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-900 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${className}`}
    >
      <ArrowLeft aria-hidden="true" className="h-4 w-4 shrink-0 rtl:rotate-180" />
      <span className="sm:hidden">Back</span>
      <span className="hidden sm:inline">{accessibleLabel}</span>
    </button>
  );
}

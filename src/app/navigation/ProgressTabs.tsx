import { Link } from 'react-router';
import { t, tk } from '../i18n/i18n.ts';

type ProgressTab = 'runs' | 'weekly';

const TABS: Array<{ id: ProgressTab; label: string; to: string }> = [
  { id: 'runs', label: tk('Compare runs'), to: '/compare' },
  { id: 'weekly', label: tk('Weekly'), to: '/weekly' },
];

/**
 * The two views behind the "Progress" nav item: run-by-run comparison and weekly totals.
 * Links, not a radio group, so each view keeps its own URL and Back works between them.
 */
export function ProgressTabs({ active }: { active: ProgressTab }) {
  return (
    <nav aria-label={t('Progress views')} className="g-seg g-seg-touch self-start" data-testid="progress-tabs">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          to={tab.to}
          aria-current={tab.id === active ? 'page' : undefined}
          className={tab.id === active ? 'g-seg-option is-on' : 'g-seg-option'}
        >
          {t(tab.label)}
        </Link>
      ))}
    </nav>
  );
}

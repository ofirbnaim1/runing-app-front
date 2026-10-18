import { Link } from 'react-router';
import { t, tk } from '../i18n/i18n.ts';

export type ProgressTab = 'weekly' | 'runs' | 'fitness';

const TABS: Array<{ id: ProgressTab; label: string; to: string }> = [
  { id: 'weekly', label: tk('Weekly'), to: '/progress' },
  { id: 'runs', label: tk('Compare runs'), to: '/compare' },
  { id: 'fitness', label: tk('Fitness'), to: '/progress?tab=fitness' },
];

/**
 * The three views behind the "Progress" nav item: Weekly, Compare runs, Fitness. Links, not a radio group,
 * so each view keeps its own URL and Back works between them. In RTL the first tab is on the right.
 */
export function ProgressTabs({ active }: { active: ProgressTab }) {
  return (
    <nav aria-label={t('Progress views')} className="g-seg g-seg-touch self-start" data-testid="progress-tabs">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          to={tab.to}
          replace
          aria-current={tab.id === active ? 'page' : undefined}
          className={tab.id === active ? 'g-seg-option is-on' : 'g-seg-option'}
        >
          {t(tab.label)}
        </Link>
      ))}
    </nav>
  );
}

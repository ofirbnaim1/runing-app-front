import { Link } from 'react-router';
import { CalendarPlus, MessagesSquare, Plus } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { NEW_LIBRARY_WORKOUT_STATE, buildAssignWorkoutPath } from '../../planning/assign-athlete-link';

/**
 * Quick actions (A+ part F): new workout, schedule a workout (opens the assign flow), and conversations with the unread badge. The board is
 * not here: it is in the bottom navigation already. `withNew={false}` when the top bar has "New workout".
 */
export function CoachQuickActions({ unread, withNew = true, className = '' }: { unread: number | null; withNew?: boolean; className?: string }) {
  return (
    <nav className={`g-cm-actions ${className}`} aria-label={t('Quick actions')}>
      {withNew ? (
        <Link className="g-btn g-btn-sm" to="/planning/templates" state={NEW_LIBRARY_WORKOUT_STATE}>
          <Plus aria-hidden="true" />
          {t('New workout')}
        </Link>
      ) : null}
      <Link className="g-btn g-btn-sm" to={buildAssignWorkoutPath(null)} data-testid="quick-action-assign">
        <CalendarPlus aria-hidden="true" />
        {t('Schedule a workout')}
      </Link>
      <Link className="g-btn g-btn-sm" to="/planning/conversations" aria-label={unread ? t('Conversations, {count} unread', { count: unread }) : undefined}>
        <MessagesSquare aria-hidden="true" />
        {t('Conversations')}
        {unread ? <span className="g-cm-badge g-num" aria-hidden="true">{unread}</span> : null}
      </Link>
    </nav>
  );
}

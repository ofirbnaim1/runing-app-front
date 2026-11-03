import { useState } from 'react';
import { Link } from 'react-router';
import { CalendarPlus, MessagesSquare, Plus } from 'lucide-react';
import { t } from '../../../i18n/i18n.ts';
import { NEW_LIBRARY_WORKOUT_STATE, buildAssignWorkoutPath } from '../../planning/assign-athlete-link';
import { BottomSheet } from '../../ui/bottom-sheet';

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

/**
 * Phone header of Today: conversations as an icon with the unread badge, and one accent "+" that opens a
 * sheet with "New workout" and "Schedule a workout". The computer keeps the actions in the top bar.
 */
export function CoachTodayActions({ unread, className = '' }: { unread: number | null; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`flex shrink-0 items-center gap-2 ${className}`}>
      <Link
        className="g-icon-btn g-cm-head-btn"
        to="/planning/conversations"
        aria-label={unread ? t('Conversations, {count} unread', { count: unread }) : t('Conversations')}
        data-testid="today-conversations"
      >
        <MessagesSquare aria-hidden="true" />
        {unread ? <span className="g-cm-badge g-cm-head-badge g-num" aria-hidden="true">{unread}</span> : null}
      </Link>
      <button
        type="button"
        className="g-icon-btn g-cm-head-btn g-cm-head-plus"
        aria-haspopup="dialog"
        aria-label={t('Create')}
        data-testid="today-create"
        onClick={() => setOpen(true)}
      >
        <Plus aria-hidden="true" />
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title={t('Create')} data-testid="today-create-sheet">
        <ul className="g-list m-0 list-none p-0">
          <li>
            <Link className="g-cm-create" to="/planning/templates" state={NEW_LIBRARY_WORKOUT_STATE} onClick={() => setOpen(false)}>
              <span className="g-cm-create-icon" aria-hidden="true"><Plus /></span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="t-body text-g-text">{t('New workout')}</span>
                <span className="g-small g-muted">{t('Build a workout in the Library')}</span>
              </span>
            </Link>
          </li>
          <li>
            <Link className="g-cm-create" to={buildAssignWorkoutPath(null)} data-testid="quick-action-assign" onClick={() => setOpen(false)}>
              <span className="g-cm-create-icon" aria-hidden="true"><CalendarPlus /></span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="t-body text-g-text">{t('Schedule a workout')}</span>
                <span className="g-small g-muted">{t('For an athlete or a group')}</span>
              </span>
            </Link>
          </li>
        </ul>
      </BottomSheet>
    </div>
  );
}

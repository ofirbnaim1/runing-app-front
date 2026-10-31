import type { ReactNode } from 'react';
import { t } from '../../../i18n/i18n.ts';
import { GlassCard } from '../../glass';

export type SideColumnProps = {
  /** Title of the newest conversation that has an unread message, if any. */
  unreadTitle?: string;
  unreadCount: number;
  onOpenConversations: () => void;
  /** The next race, e.g. "10 ק"מ · 12.12". */
  goalText?: string;
  weekDistanceText: string;
  weekTargetText?: string;
};

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <GlassCard as="section" padding="sm" className="flex min-w-0 flex-col gap-2">
      <h2 className="g-label m-0">{title}</h2>
      {children}
    </GlassCard>
  );
}

/**
 * The conversation, the next goal and the week in numbers: a sticky side column on the computer, and on the phone
 * the same three cards under the tab's content (side by side from sm).
 */
export function AthleteSideColumn({ unreadTitle, unreadCount, onOpenConversations, goalText, weekDistanceText, weekTargetText }: SideColumnProps) {
  return (
    <aside className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3 lg:sticky lg:top-24 lg:flex lg:flex-col lg:self-start" aria-label={t('Athlete summary')} data-testid="athlete-side-column">
      <SideCard title={t('Latest conversation')}>
        {unreadCount > 0 ? (
          <>
            <p className="t-body m-0 break-words text-g-text">{unreadTitle || t('A workout')}</p>
            <button type="button" className="g-btn g-btn-sm w-fit" onClick={onOpenConversations}>{t('Conversations')}</button>
          </>
        ) : (
          <>
            <p className="t-small g-muted m-0">{t('No new messages.')}</p>
            <button type="button" className="g-btn g-btn-sm w-fit" onClick={onOpenConversations}>{t('Conversations')}</button>
          </>
        )}
      </SideCard>
      <SideCard title={t('Next goal')}>
        <p className="t-body m-0 break-words text-g-text">{goalText || t('No upcoming race.')}</p>
      </SideCard>
      <SideCard title={t('This week in numbers')}>
        <p className="m-0 flex items-baseline gap-2">
          <span className="g-mid g-num" dir="ltr">{weekDistanceText}</span>
          {weekTargetText ? <span className="t-small g-muted g-num">{weekTargetText}</span> : null}
        </p>
      </SideCard>
    </aside>
  );
}

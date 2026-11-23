import { useRef, type KeyboardEvent } from 'react';
import { t, tk } from '../../../i18n/i18n.ts';
import { ATHLETE_VIEW_TABS, type AthleteViewTab } from '../../../navigation/athleteViewUrl.ts';
import { getRovingIndex } from '../../glass/glass-utils.ts';

const TAB_LABEL: Record<AthleteViewTab, string> = {
  board: tk('Board'),
  performance: tk('Performance'),
  conversations: tk('Conversations'),
  profile: tk('Profile'),
  intake: tk('Intake'),
};

export function athleteTabId(tab: AthleteViewTab) {
  return `athlete-tab-${tab}`;
}

export function athletePanelId(tab: AthleteViewTab) {
  return `athlete-panel-${tab}`;
}

type Props = {
  value: AthleteViewTab;
  onChange: (tab: AthleteViewTab) => void;
  /** Unread conversations, shown as a count on the Conversations tab. */
  unreadCount?: number;
};

/** The five tabs of the athlete view. Tab semantics with arrow-key movement; the URL stores the choice. */
export function AthleteViewTabs({ value, onChange, unreadCount = 0 }: Props) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = getRovingIndex(index, event.key, ATHLETE_VIEW_TABS.length, () => false);
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(ATHLETE_VIEW_TABS[next]);
  };

  return (
    <div role="tablist" aria-label={t('Athlete sections')} className="g-seg g-seg-fill g-seg-touch g-page-tabs" data-glass="athlete-tabs">
      {ATHLETE_VIEW_TABS.map((tab, index) => {
        const selected = tab === value;
        return (
          <button
            key={tab}
            ref={(element) => { refs.current[index] = element; }}
            type="button"
            role="tab"
            id={athleteTabId(tab)}
            aria-selected={selected}
            aria-controls={athletePanelId(tab)}
            tabIndex={selected ? 0 : -1}
            className={`g-seg-option${selected ? ' is-on' : ''}`}
            onClick={() => onChange(tab)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {t(TAB_LABEL[tab])}
            {tab === 'conversations' && unreadCount > 0 ? (
              <span className="g-num inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 t-caption font-bold" style={{ background: 'var(--g-grad)', color: 'var(--g-on-accent)' }} aria-label={t('{count} unread', { count: unreadCount })}>
                {unreadCount}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

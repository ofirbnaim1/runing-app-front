import { Link } from 'react-router';
import { CalendarRange, ClipboardCheck } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { CardChevron } from '../glass';
import { todayIsoDate } from '../planning/assignment-board';
import { PROPOSAL_REVIEW_PATH } from '../coach/proposal-review/proposal-review.ts';
import { useWeekProposals } from './useWeekProposals';
import { proposalWeekStart, weekRangeText } from './week-proposal-view.ts';

export const WEEK_PROPOSAL_PATH = '/planning/proposal';

/** "שבוע מוצע" opens on the board: the proposed week with its suggestions open beside it (2026-11-29). */
export function boardProposalPath(weekStart: string): string {
  return `/planning/assignments?week=${weekStart}&date=${weekStart}&panel=suggestions`;
}

/**
 * Coach Today, every day: "שבוע מוצע" and "תחקיר הצעות" as real buttons, the same as the quick actions
 * (new workout / schedule / conversations). The week proposal button carries the count of ready weeks as a badge,
 * and a second, amber badge when weeks wait for review. It is always there, also before the proposals load.
 */
export function WeekProposalCard() {
  const weekStart = proposalWeekStart(todayIsoDate());
  const api = useWeekProposals(weekStart);
  const ready = api.load.status === 'ready' ? api.counts.ready : 0;
  const review = api.load.status === 'ready' ? api.counts.review : 0;
  const label = [t('Week proposal'), ready ? t('Ready {count}', { count: ready }) : '', review ? t('To review {count}', { count: review }) : '']
    .filter(Boolean).join(' · ');
  return (
    <nav className="g-cm-actions g-cm-proposal-actions" aria-label={t('Week proposal')}>
      <Link
        className="g-btn g-btn-sm"
        to={boardProposalPath(weekStart)}
        aria-label={label}
        data-section={ready || review ? 'week-proposal' : 'week-proposal-empty'}
      >
        <CalendarRange aria-hidden="true" />
        {t('Week proposal')}
        {ready ? <span className="g-cm-badge g-num" aria-hidden="true">{ready}</span> : null}
        {review ? <span className="g-cm-badge g-cm-badge-warn g-num" aria-hidden="true">{review}</span> : null}
      </Link>
      <Link className="g-btn g-btn-sm" to={PROPOSAL_REVIEW_PATH} data-testid="home-proposal-debrief-link">
        <ClipboardCheck aria-hidden="true" />
        {t('Proposal review')}
      </Link>
    </nav>
  );
}

/** Nothing to approve yet: a quiet line that still leads to "שבוע מוצע", so the screen stays reachable. */
function NoProposalsLine({ weekStart }: { weekStart: string }) {
  return (
    <Link to={boardProposalPath(weekStart)} className="g-small g-muted flex min-w-0 items-center gap-2 px-1" data-section="week-proposal-empty">
      <CalendarRange className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{t('No new proposals')}</span>
      <CardChevron />
    </Link>
  );
}

// Athletes tab (roster), every day: one line that opens "שבוע מוצע".
export function WeekProposalRow() {
  const weekStart = proposalWeekStart(todayIsoDate());
  const api = useWeekProposals(weekStart);
  if (api.load.status !== 'ready') return null;
  if (api.proposals.length === 0) return <NoProposalsLine weekStart={weekStart} />;
  const { counts } = api;
  return (
    <Link
      to={boardProposalPath(weekStart)}
      className="g-glass g-card flex min-w-0 items-center gap-2 text-g-text"
      data-section="week-proposal-row"
      style={{ paddingBlock: 10 }}
    >
      <CalendarRange className="h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
      <span className="g-small min-w-0 flex-1 truncate font-semibold">{t('Week proposal · {range}', { range: weekRangeText(weekStart) })}</span>
      <span className="g-small g-num shrink-0 text-g-text-2">
        {t('Ready {count}', { count: counts.ready })}
        {counts.review > 0 ? <span className="g-wp-warn"> · {t('To review {count}', { count: counts.review })}</span> : null}
      </span>
      <CardChevron />
    </Link>
  );
}

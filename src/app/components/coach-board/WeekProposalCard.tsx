import { Link } from 'react-router';
import { CalendarRange } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import { CardChevron } from '../glass';
import { todayIsoDate } from '../planning/assignment-board';
import { useWeekProposals } from './useWeekProposals';
import { proposalWeekStart, weekRangeText } from './week-proposal-view.ts';

export const WEEK_PROPOSAL_PATH = '/planning/proposal';

// Coach Today, from Thursday: next week's proposals at a glance. The whole card opens "שבוע מוצע".
export function WeekProposalCard() {
  const weekStart = proposalWeekStart(todayIsoDate());
  return weekStart ? <WeekProposalSummary weekStart={weekStart} /> : null;
}

/** Nothing to approve yet: a quiet line that still leads to "שבוע מוצע", so the screen stays reachable. */
function NoProposalsLine() {
  return (
    <Link to={WEEK_PROPOSAL_PATH} className="g-small g-muted flex min-w-0 items-center gap-2 px-1" data-section="week-proposal-empty">
      <CalendarRange className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{t('No new proposals')}</span>
      <CardChevron />
    </Link>
  );
}

function WeekProposalSummary({ weekStart }: { weekStart: string }) {
  const api = useWeekProposals(weekStart);
  if (api.load.status !== 'ready') return null;
  if (api.proposals.length === 0) return <NoProposalsLine />;
  const { counts, proposals } = api;
  const review = proposals.filter((row) => row.status === 'review').map((row) => row.name);
  const live = proposals.filter((row) => row.status === 'review' || row.status === 'ready');
  const km = live.reduce((sum, row) => sum + row.km, 0);
  return (
    <Link to={WEEK_PROPOSAL_PATH} className="g-glass g-card flex min-w-0 flex-col gap-3 text-g-text" data-section="week-proposal">
      <span className="flex min-w-0 items-center gap-2">
        <CalendarRange className="h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
        <h2 className="g-label m-0 min-w-0 flex-1 truncate">{t('Week proposal · {range}', { range: weekRangeText(weekStart) })}</h2>
        <CardChevron />
      </span>
      <span className="g-wp-stats">
        <span><b className="g-num">{counts.ready}</b>{t('Ready')}</span>
        <span><b className="g-num">{counts.review}</b>{t('To review')}</span>
        <span><b className="g-num">{counts.approved}</b>{t('Approved')}</span>
      </span>
      {live.length > 0 ? (
        <span className="g-small text-g-text-2">{t('{km} km proposed for {count} athletes', { km: Math.round(km), count: live.length })}</span>
      ) : null}
      {review.length > 0 ? (
        <span className="g-small g-wp-warn">⚠ {tn(review.length, '{names} needs your look', '{names} need your look', { names: review.join(', ') })}</span>
      ) : live.length === 0 ? (
        <span className="g-small text-g-text-2">✓ {t('Every week is handled')}</span>
      ) : null}
    </Link>
  );
}

// Athletes tab (roster), from Thursday: one line that opens "שבוע מוצע".
export function WeekProposalRow() {
  const weekStart = proposalWeekStart(todayIsoDate());
  return weekStart ? <WeekProposalLine weekStart={weekStart} /> : null;
}

function WeekProposalLine({ weekStart }: { weekStart: string }) {
  const api = useWeekProposals(weekStart);
  if (api.load.status !== 'ready') return null;
  if (api.proposals.length === 0) return <NoProposalsLine />;
  const { counts } = api;
  return (
    <Link to={WEEK_PROPOSAL_PATH} className="g-glass g-card flex min-w-0 items-center gap-2 text-g-text" data-section="week-proposal-row" style={{ paddingBlock: 10 }}>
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

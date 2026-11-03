import { Link } from 'react-router';
import { CalendarRange } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { CardChevron } from '../glass';
import { todayIsoDate } from '../planning/assignment-board';
import { useWeekProposals } from './useWeekProposals';
import { proposalWeekStart, weekRangeText } from './week-proposal-view.ts';

export const WEEK_PROPOSAL_PATH = '/planning/proposal';

// Coach Today, from Thursday: next week's proposals as one row inside "Needs you"; the row opens "שבוע מוצע".
export function WeekProposalCard() {
  const weekStart = proposalWeekStart(todayIsoDate());
  return weekStart ? <WeekProposalLine weekStart={weekStart} inline /> : null;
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

// Athletes tab (roster), from Thursday: one line that opens "שבוע מוצע".
export function WeekProposalRow() {
  const weekStart = proposalWeekStart(todayIsoDate());
  return weekStart ? <WeekProposalLine weekStart={weekStart} /> : null;
}

function WeekProposalLine({ weekStart, inline = false }: { weekStart: string; inline?: boolean }) {
  const api = useWeekProposals(weekStart);
  if (api.load.status !== 'ready') return null;
  if (api.proposals.length === 0) return <NoProposalsLine />;
  const { counts } = api;
  return (
    <Link
      to={WEEK_PROPOSAL_PATH}
      className={inline ? 'g-cm-lead-row flex min-w-0 items-center gap-2 text-g-text' : 'g-glass g-card flex min-w-0 items-center gap-2 text-g-text'}
      data-section={inline ? 'week-proposal' : 'week-proposal-row'}
      style={inline ? undefined : { paddingBlock: 10 }}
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

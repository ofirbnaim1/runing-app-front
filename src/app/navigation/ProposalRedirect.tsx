import { Navigate, useSearchParams } from 'react-router';
import { boardProposalPath, proposalWeekStart } from '../components/coach-board/week-proposal-view.ts';
import { todayIsoDate } from '../components/planning/assignment-board';

/** The old "שבוע מוצע" screen is gone: old links and bookmarks land on the board with its suggestions open. */
export function ProposalRedirect() {
  const [params] = useSearchParams();
  const week = /^\d{4}-\d{2}-\d{2}$/.test(params.get('week') ?? '') ? params.get('week')! : proposalWeekStart(todayIsoDate());
  const athlete = params.get('athlete')?.trim() || params.get('athleteId')?.trim() || undefined;
  return <Navigate to={boardProposalPath(week, athlete)} replace />;
}

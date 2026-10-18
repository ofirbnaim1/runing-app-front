import type { AssignmentsView } from '../coach-board/board-grid.ts';

// C5: the views of the schedule screen. The board (athletes by day) is the only week view: a table on
// desktop, one day at a time on a phone. The "List" stays for filters and the unplanned runs. The old
// day-card "Week" view ('board') is gone; an old link to it opens the board.

export function viewOptionsFor(_isDesktop: boolean): AssignmentsView[] {
  return ['athletes', 'list'];
}

/** The view a `?view=` value opens: the board, or the list. */
export function resolveInitialView(param: string | null | undefined, _isDesktop: boolean): AssignmentsView {
  return param === 'list' ? 'list' : 'athletes';
}

/** A stored legacy "Week" choice shows as the board. */
export function effectiveView(view: AssignmentsView, _isDesktop: boolean): AssignmentsView {
  return view === 'board' ? 'athletes' : view;
}

import type { AssignmentsView } from '../coach-board/board-grid.ts';

// S7-04: the views of the scheduled-workouts screen. Desktop has the athlete board ("Board") and
// the "List" only, and opens on the board; the day-card "Week" view stays on phones and tablets.

export function viewOptionsFor(isDesktop: boolean): AssignmentsView[] {
  return isDesktop ? ['athletes', 'list'] : ['board', 'athletes', 'list'];
}

/** The view a `?view=` value opens: the board on desktop by default, the week on a phone. */
export function resolveInitialView(param: string | null | undefined, isDesktop: boolean): AssignmentsView {
  if (param === 'list') return 'list';
  if (param === 'athletes') return 'athletes';
  return isDesktop ? 'athletes' : 'board';
}

/** A stored "Week" choice shows as the board when the screen turns out to be desktop (and the reverse stays). */
export function effectiveView(view: AssignmentsView, isDesktop: boolean): AssignmentsView {
  return isDesktop && view === 'board' ? 'athletes' : view;
}

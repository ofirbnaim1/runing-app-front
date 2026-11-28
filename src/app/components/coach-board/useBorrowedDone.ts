import { useEffect, useState } from 'react';
import { listCoachAssignments } from '../../api/coach';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { addDaysIso } from '../planning/assignment-board';
import { borrowedDoneWorkouts } from './board-grid';

/**
 * Done workouts planned in the week before or after that were run inside the shown week, so the board shows them
 * on their run day. One read of the three weeks around (the week's own workouts come from the screen's own query).
 */
export function useBorrowedDone(input: { clubId: string; groupId?: string; weekStart: string }): AssignedWorkout[] {
  const { clubId, groupId, weekStart } = input;
  const [items, setItems] = useState<AssignedWorkout[]>([]);

  useEffect(() => {
    let cancelled = false;
    listCoachAssignments({ clubId, ...(groupId ? { groupId } : {}), dateFrom: addDaysIso(weekStart, -7), dateTo: addDaysIso(weekStart, 13) })
      .then((response) => { if (!cancelled) setItems(borrowedDoneWorkouts(response.items ?? [], weekStart)); })
      .catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, [clubId, groupId, weekStart]);

  return items;
}

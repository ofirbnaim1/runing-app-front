import { useEffect, useMemo, useState } from 'react';
import { listCoachAssignments } from '../../api/coach';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { shiftWeeks } from '../planning/schedule-weeks';
import { lastWeekShadows, type WeekShadow } from './board-batch';
import { boardWeekRange } from './board-grid';

/** Last week's key sessions and Library workouts, dashed on the same weekday of the shown week, for comparison. */
export function useLastWeekShadows(input: {
  clubId: string;
  groupId?: string;
  weekStart: string;
  athleteIds: readonly string[];
}): Map<string, WeekShadow[]> {
  const { clubId, groupId, weekStart, athleteIds } = input;
  const [lastWeek, setLastWeek] = useState<AssignedWorkout[]>([]);

  useEffect(() => {
    let cancelled = false;
    listCoachAssignments({ clubId, ...(groupId ? { groupId } : {}), ...boardWeekRange(shiftWeeks(weekStart, -1)) })
      .then((response) => { if (!cancelled) setLastWeek(response.items ?? []); })
      .catch(() => { if (!cancelled) setLastWeek([]); });
    return () => { cancelled = true; };
  }, [clubId, groupId, weekStart]);

  return useMemo(() => lastWeekShadows({ lastWeek, athleteIds }), [athleteIds, lastWeek]);
}

import { useCallback, useEffect, useMemo, useState } from 'react';
import { listCoachAssignments } from '../../api/coach';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { shiftWeeks, startOfWeek } from '../planning/schedule-weeks';
import { ECHO_KEY, lastWeekEchoes, type WeekEcho } from './board-batch';
import { boardWeekRange } from './board-grid';

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(ECHO_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** E2: last week's Library workouts, echoed on the same weekday this week (this week and later weeks only). */
export function useLastWeekEchoes(input: {
  clubId: string;
  groupId?: string;
  weekStart: string;
  today: string;
  athleteIds: readonly string[];
  assignments: readonly AssignedWorkout[];
  templateIds: ReadonlySet<string>;
}) {
  const { clubId, groupId, weekStart, today } = input;
  const [enabled, setEnabledState] = useState(readEnabled);
  const [lastWeek, setLastWeek] = useState<AssignedWorkout[]>([]);
  const relevant = enabled && weekStart >= startOfWeek(today);

  useEffect(() => {
    if (!relevant) {
      setLastWeek([]);
      return undefined;
    }
    let cancelled = false;
    listCoachAssignments({ clubId, ...(groupId ? { groupId } : {}), ...boardWeekRange(shiftWeeks(weekStart, -1)) })
      .then((response) => { if (!cancelled) setLastWeek(response.items ?? []); })
      .catch(() => { if (!cancelled) setLastWeek([]); });
    return () => { cancelled = true; };
  }, [clubId, groupId, relevant, weekStart]);

  const echoes = useMemo<Map<string, WeekEcho>>(
    () => (relevant
      ? lastWeekEchoes({ lastWeek, thisWeek: input.assignments, athleteIds: input.athleteIds, templateIds: input.templateIds, today })
      : new Map()),
    [input.assignments, input.athleteIds, input.templateIds, lastWeek, relevant, today],
  );

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    try {
      window.localStorage.setItem(ECHO_KEY, next ? 'on' : 'off');
    } catch {
      // Blocked storage: the choice lasts for this visit.
    }
  }, []);

  return { enabled, setEnabled, echoes };
}

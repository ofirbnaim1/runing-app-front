import { useCallback, useEffect, useMemo, useState } from 'react';
import { listCoachAssignments } from '../../api/coach';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { shiftWeeks, startOfWeek } from '../planning/schedule-weeks';
import { ECHO_KEY, lastWeekEchoes, lastWeekShadows, type WeekEcho, type WeekShadow } from './board-batch';
import { boardWeekRange } from './board-grid';

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(ECHO_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * Last week's assignments, read once for two things: E2 echoes (a Library workout suggested in a free cell, this week
 * and later, behind a toggle) and the dashed shadows of last week's key/Library sessions, always shown for comparison.
 */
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
    let cancelled = false;
    listCoachAssignments({ clubId, ...(groupId ? { groupId } : {}), ...boardWeekRange(shiftWeeks(weekStart, -1)) })
      .then((response) => { if (!cancelled) setLastWeek(response.items ?? []); })
      .catch(() => { if (!cancelled) setLastWeek([]); });
    return () => { cancelled = true; };
  }, [clubId, groupId, weekStart]);

  const echoes = useMemo<Map<string, WeekEcho>>(
    () => (relevant
      ? lastWeekEchoes({ lastWeek, thisWeek: input.assignments, athleteIds: input.athleteIds, templateIds: input.templateIds, today })
      : new Map()),
    [input.assignments, input.athleteIds, input.templateIds, lastWeek, relevant, today],
  );

  const shadows = useMemo<Map<string, WeekShadow[]>>(
    () => lastWeekShadows({ lastWeek, athleteIds: input.athleteIds }),
    [input.athleteIds, lastWeek],
  );

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    try {
      window.localStorage.setItem(ECHO_KEY, next ? 'on' : 'off');
    } catch {
      // Blocked storage: the choice lasts for this visit.
    }
  }, []);

  return { enabled, setEnabled, echoes, shadows };
}

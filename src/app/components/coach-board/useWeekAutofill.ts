import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toApiError } from '../../api/client';
import { applyWeekAutofill, cancelAssignmentBatch, getWeekAutofillContext, saveWeekAutofillSettings } from '../../api/coach';
import type {
  AssignedWorkout,
  WeekAutofillAthleteContext,
  WeekAutofillContextResponse,
  WeekAutofillSettingsItem,
} from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { boardCellKey } from './board-grid';
import type { BoardToastState } from './BoardToast';
import {
  EMPTY_LOCKS,
  applySuggestionEdit,
  computeWeekAutofill,
  moveSuggestionDay,
  removeSuggestionDay,
  toApplyRun,
  weekDates,
  dayIndex,
  eligibleDates,
  type AthleteLocks,
  type AutofillResult,
  type AutofillSuggestion,
  type SuggestionEdit,
} from './week-autofill.ts';

// The board's week autofill state: the context (A) of the shown week, the coach's edits (locks), the
// live engine result per athlete, and the actions (target, rest day, approve, undo). Suggestions are
// never saved until an approval; every edit only changes local state.

export const SHOW_SUGGESTIONS_KEY = 'runningapp.board.showSuggestions';

function readShowSuggestions(): boolean {
  try {
    return globalThis.localStorage?.getItem(SHOW_SUGGESTIONS_KEY) !== 'off';
  } catch {
    return true;
  }
}

function storeShowSuggestions(value: boolean): void {
  try {
    globalThis.localStorage?.setItem(SHOW_SUGGESTIONS_KEY, value ? 'on' : 'off');
  } catch {
    // Storage can be blocked; the choice then lasts for this session only.
  }
}

type Row = { athleteId: string; name: string };

export type UseWeekAutofillOptions = {
  clubId: string;
  coachEmail: string;
  weekStart: string;
  today: string;
  rows: ReadonlyArray<Row>;
  assignments: AssignedWorkout[];
  onAssignmentsChange: (updater: (current: AssignedWorkout[]) => AssignedWorkout[]) => void;
  showToast: (toast: Omit<BoardToastState, 'id'>) => void;
  onReload: () => void;
};

export function useWeekAutofill({ clubId, coachEmail, weekStart, today, rows, assignments, onAssignmentsChange, showToast, onReload }: UseWeekAutofillOptions) {
  const [show, setShowState] = useState(readShowSuggestions);
  const [context, setContext] = useState<WeekAutofillContextResponse | null>(null);
  const [contextError, setContextError] = useState('');
  const [locks, setLocks] = useState<Record<string, AthleteLocks>>({});
  const [rebalance, setRebalance] = useState<Record<string, string[]>>({});
  const [hidden, setHidden] = useState(false);
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const request = useRef(0);
  const owner = useMemo(() => ({ clubId, coachEmail }), [clubId, coachEmail]);

  const setShow = useCallback((value: boolean) => {
    setShowState(value);
    storeShowSuggestions(value);
    if (value) setHidden(false);
  }, []);

  const loadContext = useCallback(async () => {
    const current = ++request.current;
    try {
      const response = await getWeekAutofillContext({ ...owner, weekStart });
      if (current === request.current) {
        setContext(response);
        setContextError('');
      }
    } catch (err) {
      if (current === request.current) {
        setContext(null);
        setContextError(toApiError(err).message);
      }
    }
  }, [owner, weekStart]);

  // A new week starts clean: the edits belong to the week they were made in.
  useEffect(() => {
    setLocks({});
    setRebalance({});
    setHidden(false);
    setContext(null);
    void loadContext();
  }, [loadContext]);

  const contextByAthlete = useMemo(() => {
    const map = new Map<string, WeekAutofillAthleteContext>();
    context?.athletes.forEach((item) => map.set(item.athleteId, item));
    return map;
  }, [context]);

  const active = show && !hidden;
  const effectiveToday = context?.today && context.weekStart === weekStart ? context.today : today;

  const results = useMemo(() => {
    const map = new Map<string, AutofillResult>();
    rows.forEach((row) => {
      const athlete = contextByAthlete.get(row.athleteId);
      if (!athlete) return;
      const mine = assignments.filter((item) => item.athleteId === row.athleteId);
      map.set(row.athleteId, computeWeekAutofill({
        athlete,
        assignments: mine,
        weekStart,
        today: effectiveToday,
        locks: locks[row.athleteId],
        removableIds: rebalance[row.athleteId],
      }));
    });
    return map;
  }, [assignments, contextByAthlete, effectiveToday, locks, rebalance, rows, weekStart]);

  /** Ghost chips by board cell. Empty while suggestions are hidden. */
  const ghosts = useMemo(() => {
    const map = new Map<string, AutofillSuggestion[]>();
    if (!active) return map;
    results.forEach((result, athleteId) => {
      result.suggestions.forEach((item) => {
        const key = boardCellKey(athleteId, item.date);
        map.set(key, [...(map.get(key) ?? []), item]);
      });
    });
    return map;
  }, [active, results]);

  /** Assignments the coach chose to replace in a rebalance (shown struck through). */
  const replacing = useMemo(() => new Set(Object.values(rebalance).flat()), [rebalance]);

  const restDaysFor = useCallback((athleteId: string): number[] => {
    const athlete = contextByAthlete.get(athleteId);
    return athlete ? (athlete.restDaysThisWeek ?? athlete.restDays ?? []) : [];
  }, [contextByAthlete]);

  const mergeAthletes = useCallback((response: WeekAutofillContextResponse | null | undefined) => {
    if (!response?.athletes?.length) return;
    setContext((current) => {
      if (!current) return current;
      const touched = new Map(response.athletes.map((item) => [item.athleteId, item]));
      return { ...current, athletes: current.athletes.map((item) => touched.get(item.athleteId) ?? item) };
    });
  }, []);

  const patchAthlete = useCallback((athleteId: string, patch: Partial<WeekAutofillAthleteContext>) => {
    setContext((current) => current ? { ...current, athletes: current.athletes.map((item) => item.athleteId === athleteId ? { ...item, ...patch } : item) } : current);
  }, []);

  /** B for one athlete, optimistic: the local context changes at once and rolls back on an error. */
  const saveSettings = useCallback(async (athleteId: string, item: Omit<WeekAutofillSettingsItem, 'athleteId'>, optimistic: Partial<WeekAutofillAthleteContext>) => {
    const before = contextByAthlete.get(athleteId);
    patchAthlete(athleteId, optimistic);
    try {
      const response = await saveWeekAutofillSettings({ ...owner, weekStart, items: [{ athleteId, ...item }] });
      mergeAthletes(response);
      return true;
    } catch (err) {
      if (before) patchAthlete(athleteId, before);
      showToast({ message: t('Could not save: {message}', { message: toApiError(err).message }), tone: 'error' });
      return false;
    }
  }, [contextByAthlete, mergeAthletes, owner, patchAthlete, showToast, weekStart]);

  const saveTarget = useCallback((athleteId: string, targetKm: number) => (
    saveSettings(athleteId, { targetKm }, { targetKm, targetIsCarried: false })
  ), [saveSettings]);

  /** Marks (or clears) one day as a rest day for this week only. */
  const setRestDay = useCallback((athleteId: string, date: string, rest: boolean) => {
    const index = dayIndex(date);
    const current = restDaysFor(athleteId);
    const next = rest ? Array.from(new Set([...current, index])).sort() : current.filter((value) => value !== index);
    return saveSettings(athleteId, { restDaysThisWeek: next }, { restDaysThisWeek: next });
  }, [restDaysFor, saveSettings]);

  const editSuggestion = useCallback((athleteId: string, edit: SuggestionEdit) => {
    setLocks((current) => ({ ...current, [athleteId]: applySuggestionEdit(current[athleteId] ?? EMPTY_LOCKS, edit) }));
  }, []);

  const deleteSuggestionDay = useCallback((athleteId: string, date: string) => {
    setLocks((current) => ({ ...current, [athleteId]: removeSuggestionDay(current[athleteId] ?? EMPTY_LOCKS, date) }));
  }, []);

  /** A drag of a ghost to another free day. Returns false when the day is not free. */
  const moveSuggestion = useCallback((athleteId: string, fromDate: string, toDate: string): boolean => {
    const result = results.get(athleteId);
    const athlete = contextByAthlete.get(athleteId);
    if (!result || !athlete) return false;
    const free = eligibleDates({
      athlete,
      assignments: assignments.filter((item) => item.athleteId === athleteId),
      weekStart,
      today: effectiveToday,
      ignore: new Set(rebalance[athleteId] ?? []),
    });
    const occupied = result.suggestions.some((item) => item.date === toDate);
    if (!free.includes(toDate) || occupied) return false;
    setLocks((current) => ({ ...current, [athleteId]: moveSuggestionDay(current[athleteId] ?? EMPTY_LOCKS, result.suggestions, fromDate, toDate) }));
    return true;
  }, [assignments, contextByAthlete, effectiveToday, rebalance, results, weekStart]);

  /** The days an edited suggestion can move to: free days without another suggestion, plus its own day. */
  const moveTargets = useCallback((athleteId: string, ownDate: string): string[] => {
    const result = results.get(athleteId);
    const athlete = contextByAthlete.get(athleteId);
    if (!result || !athlete) return [ownDate];
    const free = eligibleDates({
      athlete,
      assignments: assignments.filter((item) => item.athleteId === athleteId),
      weekStart,
      today: effectiveToday,
      ignore: new Set(rebalance[athleteId] ?? []),
    });
    const taken = new Set(result.suggestions.map((item) => item.date));
    return weekDates(weekStart).filter((date) => date === ownDate || (free.includes(date) && !taken.has(date)));
  }, [assignments, contextByAthlete, effectiveToday, rebalance, results, weekStart]);

  const toggleRebalance = useCallback((athleteId: string) => {
    const result = results.get(athleteId);
    setRebalance((current) => {
      if (current[athleteId]) {
        const { [athleteId]: _removed, ...rest } = current;
        return rest;
      }
      return { ...current, [athleteId]: result?.removableIds ?? [] };
    });
    setLocks((current) => ({ ...current, [athleteId]: EMPTY_LOCKS }));
  }, [results]);

  /** "Cancel suggestions": drops every edit and hides the ghosts until the toggle or the week changes. */
  const cancelSuggestions = useCallback(() => {
    setLocks({});
    setRebalance({});
    setHidden(true);
  }, []);

  const undoApproval = useCallback(async (batchId: string, ids: string[]) => {
    try {
      await cancelAssignmentBatch({ ...owner, assignmentBatchId: batchId });
      onAssignmentsChange((current) => current.filter((item) => !ids.includes(item.assignedWorkoutId)));
      showToast({ message: t('The approved runs were removed.'), tone: 'success' });
      onReload();
      void loadContext();
    } catch (err) {
      showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
      onReload();
    }
  }, [loadContext, onAssignmentsChange, onReload, owner, showToast]);

  /** C: approves the given athletes' suggestions in one call. */
  const approve = useCallback(async (athleteIds: readonly string[]) => {
    const included = athleteIds
      .map((id) => results.get(id))
      .filter((item): item is AutofillResult => Boolean(item) && (item as AutofillResult).suggestions.length > 0);
    if (included.length === 0) return false;
    const ids = included.map((item) => item.athleteId);
    const replaceAssignmentIds = ids.flatMap((id) => rebalance[id] ?? []);
    setBusyIds((current) => [...current, ...ids]);
    try {
      const response = await applyWeekAutofill({
        ...owner,
        weekStart,
        replaceAssignmentIds: replaceAssignmentIds.length > 0 ? replaceAssignmentIds : undefined,
        athletes: included.map((item) => ({ athleteId: item.athleteId, runs: item.suggestions.map(toApplyRun) })),
      });
      const created = response.items ?? [];
      onAssignmentsChange((current) => {
        const known = new Set(current.map((item) => item.assignedWorkoutId));
        return [...current.filter((item) => !replaceAssignmentIds.includes(item.assignedWorkoutId)), ...created.filter((item) => !known.has(item.assignedWorkoutId))];
      });
      setLocks((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
      setRebalance((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
      const createdIds = created.map((item) => item.assignedWorkoutId);
      showToast({
        message: t('Approved {count} runs for {athletes} athletes.', { count: response.createdCount, athletes: ids.length }),
        tone: 'success',
        onUndo: response.assignmentBatchId ? () => void undoApproval(response.assignmentBatchId, createdIds) : undefined,
      });
      return true;
    } catch (err) {
      showToast({ message: t('Could not approve: {message}', { message: toApiError(err).message }), tone: 'error' });
      return false;
    } finally {
      setBusyIds((current) => current.filter((id) => !ids.includes(id)));
    }
  }, [onAssignmentsChange, owner, rebalance, results, showToast, undoApproval, weekStart]);

  return {
    show,
    setShow,
    active,
    hidden,
    context,
    contextError,
    contextByAthlete,
    results,
    ghosts,
    replacing,
    busyIds,
    restDaysFor,
    saveTarget,
    setRestDay,
    editSuggestion,
    deleteSuggestionDay,
    moveSuggestion,
    moveTargets,
    toggleRebalance,
    rebalancing: rebalance,
    cancelSuggestions,
    approve,
    reloadContext: loadContext,
    mergeAthletes,
  };
}

export type WeekAutofillApi = ReturnType<typeof useWeekAutofill>;

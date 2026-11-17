import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPlanningAthletes, getWorkoutTemplateFolders, getWorkoutTemplates, listCoachAssignments } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, Athlete, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { getPlanningSession } from '../../planning-session';
import { todayIsoDate } from '../planning/assignment-board';
import { shiftWeeks } from '../planning/schedule-weeks';
import { referencePace } from './assign-flow';
import type { BoardToastState } from './BoardToast';
import { useWeekAutofill } from './useWeekAutofill';
import { t } from '../../i18n/i18n.ts';
import { addDays, isLiveAssignment } from './week-autofill.ts';
import type { ProposalTemplate } from './week-proposal.ts';
import { proposalPool, proposalWorkoutSteps } from './week-proposal-catalog.ts';
import type { AthletePaceContext } from './athlete-estimate';
import type { WorkoutStep } from '../../api/planning-contracts';
import {
  STATUS_ORDER,
  cellsKm,
  countStatuses,
  longKmOf,
  proposalStatus,
  proposedCells,
  qualityCount,
  recentAverageKm,
  weekCells,
  type ProposalStatus,
  type StripCell,
} from './week-proposal-view.ts';

// The week proposal screens' data (Home card, "שבוע מוצע", athletes-tab row): the club's athletes, the Library
// and two weeks of assignments (the week before, for the compare strip, and the proposed week), run through the
// board's week autofill engine. Nothing is saved until the coach approves.

export type ProposalRow = {
  athleteId: string;
  name: string;
  status: ProposalStatus;
  cells: Array<StripCell | null>;
  previousCells: Array<StripCell | null>;
  km: number;
  averageKm: number | null;
  /** The approved season plan's km for this week, when the plan built it. */
  planKm: number | null;
  qualityCount: number;
  longKm: number | null;
};

/** The week's live assignments of the given athletes, as a set of ids. */
function liveWeekIds(items: readonly AssignedWorkout[], athleteIds: ReadonlySet<string>, weekStart: string): Set<string> {
  const end = addDays(weekStart, 6);
  return new Set(items
    .filter((item) => athleteIds.has(item.athleteId) && isLiveAssignment(item))
    .filter((item) => item.scheduledDate.slice(0, 10) >= weekStart && item.scheduledDate.slice(0, 10) <= end)
    .map((item) => item.assignedWorkoutId));
}

type LoadState = { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

let toastCounter = 0;

function athleteName(athlete: Athlete): string {
  return athlete.displayName || `${athlete.firstName ?? ''} ${athlete.lastName ?? ''}`.trim() || athlete.email;
}

export function useWeekProposals(weekStart: string) {
  const { clubId, coachEmail } = getPlanningSession();
  const today = todayIsoDate();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [assignments, setAssignments] = useState<AssignedWorkout[]>([]);
  const [folders, setFolders] = useState<WorkoutTemplateFolder[]>([]);
  const [toast, setToast] = useState<BoardToastState | null>(null);
  const request = useRef(0);
  const previousWeek = shiftWeeks(weekStart, -1);

  const loadAssignments = useCallback(async () => {
    const response = await listCoachAssignments({ clubId, dateFrom: previousWeek, dateTo: addDays(weekStart, 6) });
    return response.items ?? [];
  }, [clubId, previousWeek, weekStart]);

  const reload = useCallback(async () => {
    const current = ++request.current;
    try {
      const [athleteResponse, templateResponse, items] = await Promise.all([
        getPlanningAthletes(clubId),
        getWorkoutTemplates(clubId),
        loadAssignments(),
      ]);
      if (current !== request.current) return;
      setAthletes(athleteResponse.items ?? []);
      setTemplates(templateResponse.items ?? []);
      setAssignments(items);
      setLoad({ status: 'ready' });
      // Folders only place a catalog pick saved on approve; without them it goes to its type folder.
      getWorkoutTemplateFolders(clubId).then((response) => setFolders(response.items ?? [])).catch(() => {});
    } catch (error) {
      if (current === request.current) setLoad({ status: 'error', message: toApiError(error).message });
    }
  }, [clubId, loadAssignments]);

  useEffect(() => {
    setLoad({ status: 'loading' });
    void reload();
  }, [reload]);

  const active = useMemo(() => athletes.filter((athlete) => athlete.status !== 'archived'), [athletes]);
  const rows = useMemo(() => active.map((athlete) => ({ athleteId: athlete.athleteId, name: athleteName(athlete) })), [active]);
  const reference = useMemo(() => referencePace(active.map((athlete) => ({ pace: { anchors: athlete.paceAnchors, thresholdPaceSeconds: athlete.thresholdPaceSeconds } }))), [active]);
  // The Library sized for each athlete's paces, as on the board.
  const proposalTemplates = useMemo(() => {
    const live = templates.filter((template) => template.status !== 'archived');
    const byId = new Map(active.map((athlete) => [athlete.athleteId, athlete]));
    const cache = new Map<string, ProposalTemplate[]>();
    return (athleteId: string) => {
      const cached = cache.get(athleteId);
      if (cached) return cached;
      const athlete = byId.get(athleteId);
      const pace = athlete ? { anchors: athlete.paceAnchors, thresholdPaceSeconds: athlete.thresholdPaceSeconds } : reference;
      const sized = proposalPool(live, pace);
      cache.set(athleteId, sized);
      return sized;
    };
  }, [active, reference, templates]);

  // The planned paces of a proposed workout: its steps (Library or catalog) and the athlete's paces.
  const workoutSteps = useCallback((templateId: string | null | undefined): WorkoutStep[] => {
    return proposalWorkoutSteps(templates, templateId);
  }, [templates]);
  const paceOf = useCallback((athleteId: string): AthletePaceContext => {
    const athlete = active.find((item) => item.athleteId === athleteId);
    return athlete ? { anchors: athlete.paceAnchors, thresholdPaceSeconds: athlete.thresholdPaceSeconds } : reference;
  }, [active, reference]);

  const showToast = useCallback((next: Omit<BoardToastState, 'id'>) => {
    toastCounter += 1;
    setToast({ ...next, id: toastCounter });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);
  const onAssignmentsChange = useCallback((updater: (current: AssignedWorkout[]) => AssignedWorkout[]) => setAssignments(updater), []);
  const onReload = useCallback(() => {
    void loadAssignments().then(setAssignments).catch(() => { /* The screen keeps what it shows. */ });
  }, [loadAssignments]);

  const onTemplatesCreated = useCallback((saved: WorkoutTemplate[]) => setTemplates((current) => [...current, ...saved]), []);
  const autofill = useWeekAutofill({
    clubId, coachEmail, weekStart, today, rows, assignments, onAssignmentsChange, showToast, onReload, proposalTemplates, folders, onTemplatesCreated,
  });

  const proposals = useMemo<ProposalRow[]>(() => {
    const list = rows.map((row) => {
      const mine = assignments.filter((item) => item.athleteId === row.athleteId);
      const result = autofill.results.get(row.athleteId);
      const context = autofill.contextByAthlete.get(row.athleteId);
      const cells = proposedCells(weekStart, mine, result);
      return {
        athleteId: row.athleteId,
        name: row.name,
        status: proposalStatus({ result, context, assignments: mine, weekStart }),
        cells,
        previousCells: weekCells(previousWeek, mine),
        km: cellsKm(cells),
        averageKm: recentAverageKm(context),
        planKm: result?.proposal?.season?.plannedKm ?? null,
        qualityCount: qualityCount(cells),
        longKm: longKmOf(result, cells),
      };
    });
    return list.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name, 'he'));
  }, [assignments, autofill.contextByAthlete, autofill.results, previousWeek, rows, weekStart]);

  // Approving a week twice (a second window, a second coach) would schedule it twice. Before anything is written
  // the week is read again: when it already holds workouts this screen has not seen, they are shown instead and
  // nothing is approved, so the coach decides on the week as it really is.
  const approving = useRef(false);
  const approve = useCallback(async (athleteIds: readonly string[]) => {
    if (approving.current) return false;
    approving.current = true;
    try {
      const ids = new Set(athleteIds);
      let fresh: AssignedWorkout[];
      try {
        fresh = await loadAssignments();
      } catch {
        showToast({ message: t('Could not check the week before approving. Try again.'), tone: 'error' });
        return false;
      }
      const known = liveWeekIds(assignments, ids, weekStart);
      const changed = [...liveWeekIds(fresh, ids, weekStart)].some((id) => !known.has(id));
      if (changed) {
        setAssignments(fresh);
        showToast({ message: t('This week was already scheduled from another window. Nothing was approved: the week is shown as it is now.'), tone: 'error' });
        return false;
      }
      return await autofill.approve(athleteIds);
    } finally {
      approving.current = false;
    }
  }, [assignments, autofill, loadAssignments, showToast, weekStart]);

  // Only an athlete who gets workouts on the watch has drafts: everyone else sees a scheduled workout at once.
  const garminAthleteIds = useMemo(() => new Set(active.filter((athlete) => athlete.garminConnected === true).map((athlete) => athlete.athleteId)), [active]);

  const counts = useMemo(() => countStatuses(proposals.map((row) => row.status)), [proposals]);
  // The context loads after the lists: until it does, every week would look "planned by you".
  const ready = load.status === 'ready' && (autofill.context !== null || autofill.contextError !== '');

  return {
    load: ready ? load : load.status === 'error' ? load : ({ status: 'loading' } as LoadState),
    contextError: autofill.contextError,
    reload: () => { void reload(); autofill.reloadContext(); },
    weekStart,
    today,
    rows,
    proposals,
    counts,
    proposalTemplates,
    workoutSteps,
    paceOf,
    autofill,
    approve,
    assignments,
    onAssignmentsChange,
    reloadAssignments: onReload,
    garminAthleteIds,
    toast,
    dismissToast,
  };
}

export type WeekProposalsApi = ReturnType<typeof useWeekProposals>;

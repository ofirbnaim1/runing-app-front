import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toApiError } from '../../api/client';
import { applyWeekAutofill, assignWorkoutTemplate, cancelAssignment, cancelAssignmentBatch, createWorkoutTemplate, getWeekAutofillContext, saveWeekAutofillSettings, updateAssignmentContent } from '../../api/coach';
import type {
  AssignedWorkout,
  AssignmentProposalSnapshot,
  WeekAutofillApplyRun,
  WeekAutofillAthleteContext,
  WeekAutofillBlockedDate,
  WeekAutofillContextResponse,
  WeekAutofillSettingsItem,
  WorkoutTemplate,
  WorkoutTemplateFolder,
} from '../../api/planning-contracts';
import { t, tn } from '../../i18n/i18n.ts';
import { replaceAssignment as mergeAssignment } from '../planning/assignment-edit';
import { formatDayLabel } from '../planning/schedule-weeks';
import { assignmentContentPayload } from './board-actions';
import { boardCellKey } from './board-grid';
import type { BoardToastState } from './BoardToast';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { toRaceApplyRuns, type RaceDayEdit, type RaceDayPlan } from './race-plan.ts';
import { matchOriginals, matchRaceOriginals } from './proposal-origin.ts';
import {
  EMPTY_LOCKS,
  computeWeekAutofill,
  moveSuggestionDay,
  removeSuggestionDay,
  toApplyRun,
  weekDates,
  dayIndex,
  eligibleDates,
  resolveEasyTarget,
  extensionContentPayload,
  liveRemovableIds,
  type AthleteLocks,
  type AutofillResult,
  type AutofillSuggestion,
  type ProposalMode,
  type QualityCustom,
  approvedWeekKm,
} from './week-autofill.ts';
import { saveWeekProposalSnapshots, type SaveWeekProposalSnapshotsRequest } from '../../api/proposal-review';
import type { RejectReasonTarget } from './reject-reason.ts';
import { forgetSent, snapshotContext, snapshotKey, snapshotPicks, takeUnsent, weekHasKeySession, withoutWeekKeySessions } from './week-proposal-snapshot.ts';
import { computeWeekProposal, editQualityLock, editRunLock, firstWeekAutofill, frozenQuality, phaseLabel, type ProposalTemplate } from './week-proposal.ts';
import { firstName, sharedQuality, type SharedQuality } from './shared-quality.ts';
import { allCatalogCandidates, isCatalogPick } from './week-proposal-catalog.ts';
import { typeFolderId } from './assign-families';
import { toPlanSteps } from '../planning/workout-builder-state';
import { describeSteps } from '../planning/workout-description';
import { codeTypeOf } from '../planning/workout-code-reading';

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

// The coach's unsaved edits of a week (changed sessions and week modes) last for the browser tab: leaving the
// board for a workout page and coming back keeps them. They are still saved only on approval.
export const WEEK_DRAFT_KEY = 'runningapp.board.weekDraft';

type WeekDraft = { locks: Record<string, AthleteLocks>; modes: Record<string, ProposalMode> };

const weekDraftKey = (clubId: string, weekStart: string) => `${WEEK_DRAFT_KEY}:${clubId}:${weekStart}`;

export function readWeekDraft(clubId: string, weekStart: string): WeekDraft {
  try {
    const raw = globalThis.sessionStorage?.getItem(weekDraftKey(clubId, weekStart));
    const draft = raw ? JSON.parse(raw) as Partial<WeekDraft> : null;
    return { locks: draft?.locks ?? {}, modes: draft?.modes ?? {} };
  } catch {
    return { locks: {}, modes: {} };
  }
}

function storeWeekDraft(clubId: string, weekStart: string, draft: WeekDraft): void {
  try {
    const key = weekDraftKey(clubId, weekStart);
    if (Object.keys(draft.locks).length === 0 && Object.keys(draft.modes).length === 0) globalThis.sessionStorage?.removeItem(key);
    else globalThis.sessionStorage?.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage can be blocked or full; the edits then last until the board is left.
  }
}

type Row = { athleteId: string; name: string };

/** What the coach rejected for one athlete this week (stored with the settings, so it survives a reload). */
export type WeekRejection = { all: boolean; dates: string[] };

const NO_REJECTION: WeekRejection = { all: false, dates: [] };

export function rejectionOf(athlete: WeekAutofillAthleteContext | undefined): WeekRejection {
  return athlete ? { all: athlete.rejectedAllThisWeek ?? false, dates: athlete.rejectedDatesThisWeek ?? [] } : NO_REJECTION;
}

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
  /** The board's calendar events: a race edited on the board (goal time, distance) shows in its plan at once. */
  events?: readonly CalendarEvent[];
  /** The Library sized for one athlete: with it (and a backend that sends history) the week proposal builds the week. */
  proposalTemplates?: (athleteId: string) => readonly ProposalTemplate[];
  /** The Library folders: a catalog pick is saved in its type folder on approve. */
  folders?: readonly WorkoutTemplateFolder[];
  /** Catalog picks the approve saved to the Library. */
  onTemplatesCreated?: (templates: WorkoutTemplate[]) => void;
};

/** The context's race details, overlaid with the board's live race events (matched by event id). */
export function withLiveRaces(blocked: readonly WeekAutofillBlockedDate[], events: readonly CalendarEvent[] | undefined): WeekAutofillBlockedDate[] {
  if (!events?.length) return [...blocked];
  const byId = new Map(events.map((event) => [event.eventId, event]));
  return blocked.map((item) => {
    const event = item.reason === 'race' && item.eventId ? byId.get(item.eventId) : undefined;
    if (!event) return item;
    return {
      ...item,
      title: event.title ?? item.title,
      distanceKm: event.distanceKm ?? null,
      goalTime: event.goalTime ?? null,
      goalTimeSeconds: null,
      racePriority: event.racePriority ?? item.racePriority,
    };
  });
}

/** Changes in a race event that move its plan: a new signature reloads the context (a new or moved race). */
function raceSignature(events: readonly CalendarEvent[] | undefined): string {
  return (events ?? [])
    .filter((event) => event.type === 'race')
    .map((event) => `${event.eventId}@${event.date}:${event.status}`)
    .sort()
    .join('|');
}

/** A quality or long-run session from the Library: assigned from its template, not with the week's other runs. */
const isPick = (item: AutofillSuggestion) => (item.kind === 'quality' || item.kind === 'long') && Boolean(item.templateId);

export function useWeekAutofill({ clubId, coachEmail, weekStart, today, rows, assignments, onAssignmentsChange, showToast, onReload, events, proposalTemplates, folders, onTemplatesCreated }: UseWeekAutofillOptions) {
  const [show, setShowState] = useState(readShowSuggestions);
  const [context, setContext] = useState<WeekAutofillContextResponse | null>(null);
  const [contextError, setContextError] = useState('');
  const [locks, setLocks] = useState<Record<string, AthleteLocks>>(() => readWeekDraft(clubId, weekStart).locks);
  const [rejectReason, setRejectReason] = useState<RejectReasonTarget | null>(null);
  const [rebalance, setRebalance] = useState<Record<string, string[]>>({});
  const [hidden, setHidden] = useState(false);
  const [busyIds, setBusyIds] = useState<string[]>([]);
  // The week proposal's mode per athlete (normal / light / no quality / break); a new week starts at normal.
  const [modes, setModes] = useState<Record<string, ProposalMode>>(() => readWeekDraft(clubId, weekStart).modes);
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

  // Another week brings its own edits back (none for a week not edited in this tab).
  useEffect(() => {
    setLocks(readWeekDraft(owner.clubId, weekStart).locks);
    setRebalance({});
    setHidden(false);
    setContext(null);
    void loadContext();
  }, [loadContext, owner.clubId, weekStart]);

  // A race added, moved or removed on the board changes which days are blocked: reload the context.
  const races = raceSignature(events);
  const seenRaces = useRef(races);
  useEffect(() => {
    if (seenRaces.current === races) return;
    seenRaces.current = races;
    void loadContext();
  }, [loadContext, races]);

  // The race events only change when one of their fields does (the board passes a new array on each render).
  const raceFields = (events ?? [])
    .filter((event) => event.type === 'race')
    .map((event) => [event.eventId, event.title, event.distanceKm, event.goalTime, event.racePriority].join('|'))
    .join('~');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const raceEvents = useMemo(() => (events ?? []).filter((event) => event.type === 'race'), [raceFields]);

  const contextByAthlete = useMemo(() => {
    const map = new Map<string, WeekAutofillAthleteContext>();
    context?.athletes.forEach((item) => map.set(item.athleteId, { ...item, blockedDates: withLiveRaces(item.blockedDates ?? [], raceEvents) }));
    return map;
  }, [context, raceEvents]);

  const active = show && !hidden;
  const effectiveToday = context?.today && context.weekStart === weekStart ? context.today : today;

  /** The engine's result for one athlete, with the coach's edits (`withLocks`) or as the system made it. */
  const computeOne = useCallback((athleteId: string, withLocks: boolean, shared?: SharedQuality): AutofillResult | null => {
    const athlete = contextByAthlete.get(athleteId);
    if (!athlete) return null;
    const mine = assignments.filter((item) => item.athleteId === athleteId);
    const rejection = rejectionOf(athlete);
    const input = {
      athlete,
      assignments: mine,
      weekStart,
      today: effectiveToday,
      locks: withLocks ? locks[athleteId] : undefined,
      removableIds: liveRemovableIds(rebalance[athleteId], mine, effectiveToday, weekStart),
      rejectedDates: rejection.dates,
    };
    // A proposal for an athlete with no history yet still keeps the first-week caps (round 2, R1).
    const result = proposalTemplates && athlete.history
      ? computeWeekProposal({ ...input, templates: proposalTemplates(athleteId), mode: modes[athleteId], shared })
      : proposalTemplates ? firstWeekAutofill(input) : computeWeekAutofill(input);
    // A rejected week suggests no runs (no ghosts, no extension) until the coach restores it. Its race-day plans
    // stay: only rejecting the race day itself hides one (rejectedDates, in the engine).
    return rejection.all
      ? {
        ...result,
        status: 'no_gap',
        suggestions: [],
        suggestedKm: 0,
        warnings: [],
        extension: null,
        unbalanced: false,
      }
      : result;
  }, [assignments, contextByAthlete, effectiveToday, locks, modes, proposalTemplates, rebalance, weekStart]);

  // Group quality: who is due the same type this week shares one Library workout, read from the proposals as the
  // system makes them. An athlete whose quality session the coach changed is not in a group.
  const shared = useMemo(() => {
    const own = new Map<string, AutofillResult>();
    rows.forEach((row) => {
      if (locks[row.athleteId]?.quality?.some((item) => item.locked)) return;
      const result = computeOne(row.athleteId, false);
      if (result) own.set(row.athleteId, result);
    });
    const names = new Map(rows.map((row) => [row.athleteId, firstName(row.name)]));
    return sharedQuality(own, (id) => names.get(id) ?? '');
  }, [computeOne, locks, rows]);

  const computeFor = useCallback(
    (athleteId: string, withLocks: boolean) => computeOne(athleteId, withLocks, shared.get(athleteId)),
    [computeOne, shared],
  );

  const results = useMemo(() => {
    const map = new Map<string, AutofillResult>();
    rows.forEach((row) => {
      const result = computeFor(row.athleteId, true);
      if (result) map.set(row.athleteId, result);
    });
    return map;
  }, [computeFor, rows]);

  // The proposal as the system makes it, for every athlete of the week (not past weeks): saved so every quality
  // session and long run the coach schedules, from any screen, is measured against it (proposal review). Without the
  // week's key sessions, no edits, no mode, no rejection. Each change is sent once; a failed save is tried again later.
  useEffect(() => {
    if (!proposalTemplates || !context || context.weekStart !== weekStart) return;
    if (weekDates(weekStart)[6] < effectiveToday) return;
    const timer = setTimeout(() => {
      const athletes: SaveWeekProposalSnapshotsRequest['athletes'] = [];
      const keys: string[] = [];
      rows.forEach((row) => {
        const athlete = contextByAthlete.get(row.athleteId);
        if (!athlete) return;
        const mine = assignments.filter((item) => item.athleteId === row.athleteId);
        const input = { athlete, assignments: withoutWeekKeySessions(mine, weekStart), weekStart, today: effectiveToday };
        const result = athlete.history
          ? computeWeekProposal({ ...input, templates: proposalTemplates(row.athleteId), shared: shared.get(row.athleteId) })
          : firstWeekAutofill(input);
        const picks = snapshotPicks(result.suggestions);
        const frozen = weekHasKeySession(mine, weekStart);
        const key = snapshotKey(owner.clubId, weekStart, row.athleteId, frozen, picks);
        if (takeUnsent([key]).length === 0) return;
        keys.push(key);
        athletes.push({ athleteId: row.athleteId, frozen, picks, context: snapshotContext(result, athlete, result.proposal ? phaseLabel(result.proposal.phase as Parameters<typeof phaseLabel>[0]) : undefined) });
      });
      if (athletes.length === 0) return;
      saveWeekProposalSnapshots({ weekStart, athletes }).catch(() => forgetSent(keys));
    }, 1500);
    return () => clearTimeout(timer);
  }, [assignments, context, contextByAthlete, effectiveToday, owner.clubId, proposalTemplates, rows, shared, weekStart]);

  /**
   * What the week proposal suggested before the coach's edits, for the athletes being approved: sent with each
   * approved run so the system's proposal can later be compared with what was scheduled.
   */
  const proposalsFor = useCallback((athleteId: string, approved: readonly AutofillSuggestion[]): Map<AutofillSuggestion, AssignmentProposalSnapshot> => {
    const original = computeFor(athleteId, false);
    const snapshots = matchOriginals(approved, original?.suggestions ?? [], modes[athleteId] ?? 'normal');
    return new Map(approved.map((run, index) => [run, snapshots[index]]));
  }, [computeFor, modes]);

  /** Race-day runs carry the untouched race plan's runs of the same day. */
  const withRaceProposals = useCallback((athleteId: string, approved: readonly WeekAutofillApplyRun[]): WeekAutofillApplyRun[] => {
    const athlete = contextByAthlete.get(athleteId);
    const original = computeFor(athleteId, false);
    const runs = athlete && original ? original.racePlans.flatMap((plan) => toRaceApplyRuns(plan, resolveEasyTarget(athlete).target)) : [];
    const snapshots = matchRaceOriginals(approved, runs, modes[athleteId] ?? 'normal');
    return approved.map((run, index) => ({ ...run, proposal: snapshots[index] }));
  }, [computeFor, contextByAthlete, modes]);

  useEffect(() => setModes(readWeekDraft(clubId, weekStart).modes), [clubId, weekStart]);

  // Stored only when the edits change: a week switch reads the new week's edits first, so the old ones never land on it.
  const draftAt = useRef({ clubId, weekStart });
  draftAt.current = { clubId, weekStart };
  useEffect(() => {
    storeWeekDraft(draftAt.current.clubId, draftAt.current.weekStart, { locks, modes });
  }, [locks, modes]);

  // A new mode is a new proposal: the athlete's edits go with the old one.
  const setMode = useCallback((athleteId: string, mode: ProposalMode) => {
    setModes((current) => ({ ...current, [athleteId]: mode }));
    setLocks((current) => ({ ...current, [athleteId]: EMPTY_LOCKS }));
  }, []);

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

  /** Race-day plans (and the missing-goal markers) by board cell. Empty while suggestions are hidden. */
  const raceGhosts = useMemo(() => {
    const map = new Map<string, RaceDayPlan>();
    if (!active) return map;
    results.forEach((result, athleteId) => {
      result.racePlans.forEach((plan) => map.set(boardCellKey(athleteId, plan.date), plan));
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

  /**
   * Saves the rejections of several athletes in one call (optimistic, rolled back on an error). The toast
   * offers Undo, which saves what was there before.
   */
  const saveRejections = useCallback(async (changes: ReadonlyArray<{ athleteId: string } & WeekRejection>, message: string | null, undoable = true): Promise<boolean> => {
    if (changes.length === 0) return false;
    const before = changes.map((change) => ({ athleteId: change.athleteId, ...rejectionOf(contextByAthlete.get(change.athleteId)) }));
    const patch = (items: ReadonlyArray<{ athleteId: string } & WeekRejection>) => items.forEach((item) => (
      patchAthlete(item.athleteId, { rejectedAllThisWeek: item.all, rejectedDatesThisWeek: item.dates })
    ));
    const send = (items: ReadonlyArray<{ athleteId: string } & WeekRejection>) => saveWeekAutofillSettings({
      ...owner,
      weekStart,
      items: items.map((item) => ({ athleteId: item.athleteId, rejectAllThisWeek: item.all, rejectedDatesThisWeek: item.dates })),
    });
    patch(changes);
    try {
      mergeAthletes(await send(changes));
    } catch (err) {
      patch(before);
      showToast({ message: t('Could not save: {message}', { message: toApiError(err).message }), tone: 'error' });
      return false;
    }
    // A quiet save (the day's suggestion gave way to a workout the coach assigned): nothing to announce or undo.
    if (message == null) return true;
    showToast({
      message,
      tone: 'success',
      onUndo: undoable
        ? () => {
          patch(before);
          void send(before).then(mergeAthletes).catch((err) => {
            showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
            void loadContext();
          });
        }
        : undefined,
    });
    return true;
  }, [contextByAthlete, loadContext, mergeAthletes, owner, patchAthlete, showToast, weekStart]);

  const dropLocks = useCallback((athleteIds: readonly string[], date?: string) => {
    setLocks((current) => {
      const next = { ...current };
      athleteIds.forEach((id) => {
        if (!next[id]) return;
        if (!date) {
          next[id] = EMPTY_LOCKS;
          return;
        }
        const { [date]: _race, ...races } = next[id].races ?? {};
        next[id] = { ...next[id], runs: next[id].runs.filter((run) => run.date !== date), races };
      });
      return next;
    });
  }, []);

  /** ✕ on a card (or the footer): rejects these athletes' suggestions for this week only. */
  const rejectWeeks = useCallback((athleteIds: readonly string[]) => {
    dropLocks(athleteIds);
    const name = rows.find((row) => row.athleteId === athleteIds[0])?.name ?? '';
    return saveRejections(
      athleteIds.map((athleteId) => ({ athleteId, all: true, dates: rejectionOf(contextByAthlete.get(athleteId)).dates })),
      athleteIds.length === 1
        ? t("Rejected {name}'s suggestions for this week.", { name })
        : tn(athleteIds.length, "Rejected one athlete's suggestions for this week.", "Rejected {count} athletes' suggestions for this week."),
    );
  }, [contextByAthlete, dropLocks, rows, saveRejections]);

  /** ✕ on one run: rejects that day only; the other runs stay as they are. */
  const rejectDay = useCallback((athleteId: string, date: string, quiet = false) => {
    // The day's quality session or long run, as the saved proposal has it (its own day and code, before any edit):
    // the reason the coach writes next is kept on that debrief entry.
    const pick = quiet ? undefined : results.get(athleteId)?.suggestions.find((item) => item.date === date && (item.kind === 'quality' || item.kind === 'long'));
    const original = pick ? proposalsFor(athleteId, [pick]).get(pick) : undefined;
    dropLocks([athleteId], date);
    const current = rejectionOf(contextByAthlete.get(athleteId));
    if (current.dates.includes(date)) return Promise.resolve(false);
    return saveRejections(
      [{ athleteId, all: current.all, dates: [...current.dates, date].sort() }],
      quiet ? null : t('Rejected the run of {day}.', { day: formatDayLabel(date) }),
    ).then((saved) => {
      if (saved && pick) {
        setRejectReason({
          athleteId,
          athleteName: rows.find((row) => row.athleteId === athleteId)?.name ?? '',
          date: original?.date ? original.date.slice(0, 10) : date,
          code: original?.code ?? pick.code ?? null,
        });
      }
      return saved;
    });
  }, [contextByAthlete, dropLocks, proposalsFor, results, rows, saveRejections]);

  /** "↺ Restore": the week's suggestions come back (the whole week and every rejected day). */
  const restoreRejections = useCallback((athleteId: string) => (
    saveRejections([{ athleteId, all: false, dates: [] }], t('The suggestions are back.'))
  ), [saveRejections]);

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

  /** A change to a race-day plan (segments, goal, warm-up); undefined puts the plan back to its default. */
  const editRacePlan = useCallback((athleteId: string, date: string, edit: RaceDayEdit | undefined) => {
    setLocks((current) => {
      const mine = current[athleteId] ?? EMPTY_LOCKS;
      const { [date]: _old, ...races } = mine.races ?? {};
      return { ...current, [athleteId]: { ...mine, races: edit ? { ...races, [date]: edit } : races } };
    });
  }, []);

  const deleteSuggestionDay = useCallback((athleteId: string, date: string) => {
    setLocks((current) => ({ ...current, [athleteId]: removeSuggestionDay(current[athleteId] ?? EMPTY_LOCKS, date) }));
  }, []);

  /**
   * A drag of a ghost to another day of the week. A day that already holds a run takes it too, and a drop right on
   * another easy or long suggestion (`intoId`) makes the two one run (owner 2026-11-28 and 2026-12-05: never refuses).
   * Returns false only for a past day or one outside the week.
   */
  const moveSuggestion = useCallback((athleteId: string, fromDate: string, toDate: string, intoId?: string | null): boolean => {
    const result = results.get(athleteId);
    if (!result || toDate < effectiveToday || !weekDates(weekStart).includes(toDate)) return false;
    // A quality session keeps its Library workout when it moves.
    const pick = result.suggestions.some((item) => item.date === fromDate && item.kind === 'quality' && item.templateId);
    setLocks((current) => ({
      ...current,
      [athleteId]: pick
        ? editQualityLock(current[athleteId] ?? EMPTY_LOCKS, result.suggestions, fromDate, { date: toDate })
        : moveSuggestionDay(current[athleteId] ?? EMPTY_LOCKS, result.suggestions, fromDate, toDate, intoId),
    }));
    return true;
  }, [effectiveToday, results, weekStart]);

  /** The week proposal's edit sheet: another Library workout or day for a quality session, or null to delete it. */
  const editQuality = useCallback((athleteId: string, fromDate: string, change: { date?: string; templateId?: string; custom?: QualityCustom } | null) => {
    const result = results.get(athleteId);
    if (!result) return;
    setLocks((current) => ({ ...current, [athleteId]: editQualityLock(current[athleteId] ?? EMPTY_LOCKS, result.suggestions, fromDate, change) }));
  }, [results]);

  /** עריכה of an easy or long run in the workout builder: the coach's version, kept in the suggestion until approval. */
  const editRun = useCallback((athleteId: string, date: string, slot: AutofillSuggestion['slot'], custom: QualityCustom) => {
    const result = results.get(athleteId);
    if (!result) return;
    setLocks((current) => ({ ...current, [athleteId]: editRunLock(current[athleteId] ?? EMPTY_LOCKS, result.suggestions, date, slot, custom) }));
  }, [results]);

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

  /** Puts the extended runs back as they were (undo). */
  const restoreRuns = useCallback(async (before: readonly AssignedWorkout[]) => {
    for (const item of before) {
      const restored = await updateAssignmentContent(item.assignedWorkoutId, assignmentContentPayload(item, owner));
      onAssignmentsChange((current) => (restored?.assignedWorkoutId ? mergeAssignment(current, restored) : current));
    }
  }, [onAssignmentsChange, owner]);

  /**
   * Library picks (quality and long-run sessions): ה7, a catalog pick is saved to the Library first (once, however
   * many athletes got it), then each is assigned from its template. Resolves to the new ids and whether one failed.
   */
  const assignPicks = useCallback(async (picks: readonly { athleteId: string; run: AutofillSuggestion; proposal?: AssignmentProposalSnapshot }[]) => {
    const saving = new Map<string, Promise<WorkoutTemplate>>();
    const templateOf = (templateId: string): Promise<string> => {
      if (!isCatalogPick(templateId)) return Promise.resolve(templateId);
      const candidate = allCatalogCandidates().find((item) => item.templateId === templateId);
      if (!candidate) return Promise.reject(new Error(templateId));
      const known = saving.get(templateId) ?? createWorkoutTemplate({
        ...owner,
        clientRequestId: crypto.randomUUID(),
        name: candidate.name,
        code: candidate.code,
        notes: '',
        workoutType: candidate.workoutType as WorkoutTemplate['workoutType'],
        folderId: typeFolderId(folders ?? [], candidate.workoutType),
        steps: toPlanSteps(candidate.steps),
      });
      saving.set(templateId, known);
      return known.then((saved) => saved.templateId);
    };
    const settled = await Promise.allSettled(picks.map(({ athleteId, run, proposal }) => templateOf(run.templateId!)
      .then((templateId) => assignWorkoutTemplate(templateId, {
        ...owner,
        scheduledDate: run.date,
        athleteId,
        // The builder's version for this athlete only: the Library workout stays as it is.
        // Its description follows its steps, never the Library workout's text (bug 2026-11-29).
        adjustments: run.custom ? [{ athleteId, name: run.custom.name, code: run.custom.code, steps: run.custom.steps, description: describeSteps(codeTypeOf(run.custom.code), run.custom.steps) }] : undefined,
        // The coach's notes written in the suggestion's editor (one athlete per call, so they are this athlete's).
        ...(run.custom?.notes !== undefined ? { notes: run.custom.notes } : {}),
        // A catalog pick becomes a Library workout here: the proposal names the workout it was saved as.
        ...(proposal ? { proposal: proposal.templateId === run.templateId ? { ...proposal, templateId } : proposal } : {}),
      }))));
    const saved = await Promise.allSettled([...saving.values()]);
    const created = saved.flatMap((item) => (item.status === 'fulfilled' ? [item.value] : []));
    if (created.length > 0) onTemplatesCreated?.(created);
    const assigned = settled.flatMap((item) => (item.status === 'fulfilled' ? item.value.items ?? [] : []));
    if (assigned.length > 0) {
      onAssignmentsChange((current) => {
        const known = new Set(current.map((item) => item.assignedWorkoutId));
        return [...current, ...assigned.filter((item) => !known.has(item.assignedWorkoutId))];
      });
    }
    return { ids: assigned.map((item) => item.assignedWorkoutId), failed: settled.some((item) => item.status === 'rejected') };
  }, [folders, onAssignmentsChange, onTemplatesCreated, owner]);

  /**
   * C: approves the given athletes' suggestions in one call. An athlete whose gap is under 5 km gets one of
   * the approved runs lengthened instead (a content edit, which also replaces it on the watch when it was sent).
   */
  const approve = useCallback(async (athleteIds: readonly string[]) => {
    const picked = athleteIds
      .map((id) => results.get(id))
      .filter((item): item is AutofillResult => Boolean(item));
    const raceRuns = (item: AutofillResult) => {
      const athlete = contextByAthlete.get(item.athleteId);
      if (!athlete) return [];
      const easy = resolveEasyTarget(athlete).target;
      return item.racePlans.flatMap((plan) => toRaceApplyRuns(plan, easy));
    };
    const included = picked.filter((item) => item.suggestions.length > 0 || raceRuns(item).length > 0);
    const extensions = picked
      .filter((item) => !included.includes(item) && item.extension)
      .map((item) => ({ athleteId: item.athleteId, extension: item.extension!, before: assignments.find((row) => row.assignedWorkoutId === item.extension!.assignmentId) }))
      .filter((item): item is typeof item & { before: AssignedWorkout } => Boolean(item.before));
    if (included.length === 0 && extensions.length === 0) return false;
    const ids = [...included.map((item) => item.athleteId), ...extensions.map((item) => item.athleteId)];
    // Only runs that can still be replaced: one cancelled or completed since the toggle is left alone (bug 2026-12-12).
    const replaceAssignmentIds = included.flatMap((item) =>
      liveRemovableIds(rebalance[item.athleteId], assignments.filter((row) => row.athleteId === item.athleteId), effectiveToday, weekStart) ?? []);
    setBusyIds((current) => [...current, ...ids]);
    try {
      let batchId: string | null = null;
      let createdCount = 0;
      let createdIds: string[] = [];
      let pickedIds: string[] = [];
      let pickFailed = false;
      if (included.length > 0) {
        // Quality picks are Library workouts: each is assigned from its template (sent like any board assign).
        const proposals = new Map(included.map((item) => [item.athleteId, proposalsFor(item.athleteId, item.suggestions)]));
        const apply = included
          .map((item) => ({
            athleteId: item.athleteId,
            runs: [
              ...item.suggestions.filter((run) => !isPick(run)).map((run) => ({ ...toApplyRun(run), proposal: proposals.get(item.athleteId)?.get(run) })),
              ...withRaceProposals(item.athleteId, raceRuns(item)),
            ],
          }))
          .filter((item) => item.runs.length > 0);
        if (apply.length > 0 || replaceAssignmentIds.length > 0) {
          const response = await applyWeekAutofill({
            ...owner,
            weekStart,
            replaceAssignmentIds: replaceAssignmentIds.length > 0 ? replaceAssignmentIds : undefined,
            athletes: apply,
          });
          const created = response.items ?? [];
          onAssignmentsChange((current) => {
            const known = new Set(current.map((item) => item.assignedWorkoutId));
            return [...current.filter((item) => !replaceAssignmentIds.includes(item.assignedWorkoutId)), ...created.filter((item) => !known.has(item.assignedWorkoutId))];
          });
          batchId = response.assignmentBatchId ?? null;
          createdCount = response.createdCount;
          createdIds = created.map((item) => item.assignedWorkoutId);
        }
        const picks = included.flatMap((item) => item.suggestions.filter(isPick).map((run) => ({ athleteId: item.athleteId, run, proposal: proposals.get(item.athleteId)?.get(run) })));
        const assigned = await assignPicks(picks);
        pickedIds = assigned.ids;
        createdCount += assigned.ids.length;
        if (assigned.failed) pickFailed = true;
      }

      const extended: AssignedWorkout[] = [];
      let watchFailed = false;
      for (const { extension, before } of extensions) {
        const updated = await updateAssignmentContent(before.assignedWorkoutId, extensionContentPayload(assignmentContentPayload(before, owner), extension));
        onAssignmentsChange((current) => (updated?.assignedWorkoutId ? mergeAssignment(current, updated) : current));
        extended.push(before);
        if (extension.sent && updated?.deliveryStatus === 'failed') watchFailed = true;
      }

      // One number for the week: the coach's target of this week becomes what was approved, so the board and the
      // athlete's screens never show a target the week does not hold. The standing target is not touched.
      const targetSync = included
        .filter((item) => !item.targetIsProposal && item.targetKm != null && Math.abs(approvedWeekKm(item) - item.targetKm) >= 1)
        .map((item) => ({ athleteId: item.athleteId, targetKm: approvedWeekKm(item), before: item.targetKm! }));
      let targetFailed = false;
      if (targetSync.length > 0 && !pickFailed) {
        try {
          mergeAthletes(await saveWeekAutofillSettings({ ...owner, weekStart, items: targetSync.map((item) => ({ athleteId: item.athleteId, targetKm: item.targetKm, targetThisWeekOnly: true })) }));
        } catch {
          targetFailed = true;
        }
      }
      const targetSynced = targetSync.length > 0 && !pickFailed && !targetFailed;

      setLocks((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
      setRebalance((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !ids.includes(id))));
      const parts: string[] = [];
      if (included.length > 0) parts.push(t('Approved {count} runs for {athletes} athletes.', { count: createdCount, athletes: included.length }));
      if (extended.length === 1) {
        const only = extensions[0].extension;
        parts.push(t('The run was extended to {km} km.', { km: only.toKm }));
      } else if (extended.length > 1) {
        parts.push(t('{count} runs were extended.', { count: extended.length }));
      }
      if (watchFailed) parts.push(t('The watch was not updated, try sending again.'));
      if (pickFailed) parts.push(t('Some quality sessions were not scheduled, try again.'));
      if (targetSynced) parts.push(targetSync.length === 1
        ? t('The week target is now {km} km, as approved.', { km: targetSync[0].targetKm })
        : t('{count} week targets now match what was approved.', { count: targetSync.length }));
      if (targetFailed) parts.push(t('The week target was not updated.'));
      const canUndo = Boolean(batchId) || extended.length > 0 || pickedIds.length > 0;
      showToast({
        message: parts.join(' '),
        tone: watchFailed || pickFailed ? 'error' : 'success',
        onUndo: canUndo
          ? () => {
            void (async () => {
              try {
                // The target goes back with the runs.
                if (targetSynced) mergeAthletes(await saveWeekAutofillSettings({ ...owner, weekStart, items: targetSync.map((item) => ({ athleteId: item.athleteId, targetKm: item.before, targetThisWeekOnly: true })) }));
                if (pickedIds.length > 0) {
                  await Promise.all(pickedIds.map((id) => cancelAssignment(id, owner)));
                  onAssignmentsChange((current) => current.filter((item) => !pickedIds.includes(item.assignedWorkoutId)));
                  if (!batchId) {
                    showToast({ message: t('The approved runs were removed.'), tone: 'success' });
                    onReload();
                    void loadContext();
                  }
                }
                if (batchId) await undoApproval(batchId, createdIds);
                if (extended.length > 0) {
                  await restoreRuns(extended);
                  if (!batchId) showToast({ message: t('The run was restored.'), tone: 'success' });
                }
              } catch (err) {
                showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
                onReload();
              }
            })();
          }
          : undefined,
      });
      return true;
    } catch (err) {
      showToast({ message: t('Could not approve: {message}', { message: toApiError(err).message }), tone: 'error' });
      onReload();
      return false;
    } finally {
      setBusyIds((current) => current.filter((id) => !ids.includes(id)));
    }
  }, [assignPicks, assignments, contextByAthlete, effectiveToday, loadContext, mergeAthletes, onAssignmentsChange, onReload, owner, proposalsFor, rebalance, restoreRuns, results, showToast, undoApproval, weekStart, withRaceProposals]);

  /**
   * "אישור ההצעה" on the workout card: only this day's suggestion. The week's other quality sessions stay as shown
   * and the easy runs rebalance around it. Resolves to the new workouts' ids (none when nothing was approved).
   */
  const approveRun = useCallback(async (athleteId: string, date: string): Promise<string[]> => {
    const result = results.get(athleteId);
    const runs = result?.suggestions.filter((item) => item.date === date) ?? [];
    if (!result || runs.length === 0) return [];
    const before = locks[athleteId];
    setBusyIds((current) => [...current, athleteId]);
    try {
      let batchId: string | null = null;
      let batchIds: string[] = [];
      // Paired against the whole week's suggestions, so a run moved here finds the day it came from.
      const proposals = proposalsFor(athleteId, result.suggestions);
      const plain = runs.filter((run) => !isPick(run));
      if (plain.length > 0) {
        const response = await applyWeekAutofill({ ...owner, weekStart, athletes: [{ athleteId, runs: plain.map((run) => ({ ...toApplyRun(run), proposal: proposals.get(run) })) }] });
        const created = response.items ?? [];
        onAssignmentsChange((current) => {
          const known = new Set(current.map((item) => item.assignedWorkoutId));
          return [...current, ...created.filter((item) => !known.has(item.assignedWorkoutId))];
        });
        batchId = response.assignmentBatchId ?? null;
        batchIds = created.map((item) => item.assignedWorkoutId);
      }
      const picked = await assignPicks(runs.filter(isPick).map((run) => ({ athleteId, run, proposal: proposals.get(run) })));
      const ids = [...batchIds, ...picked.ids];
      if (ids.length > 0) {
        setLocks((current) => {
          const mine = current[athleteId] ?? EMPTY_LOCKS;
          const quality = frozenQuality(mine, result.suggestions).filter((item) => item.date !== date);
          const { [date]: _race, ...races } = mine.races ?? {};
          return {
            ...current,
            [athleteId]: { ...mine, runs: mine.runs.filter((run) => run.date !== date), races, quality: mine.quality || quality.length > 0 ? quality : undefined },
          };
        });
      }
      showToast({
        message: picked.failed ? t('Some quality sessions were not scheduled, try again.') : t('The suggestion was approved · waiting to be sent'),
        tone: picked.failed ? 'error' : 'success',
        onUndo: ids.length > 0
          ? () => {
            void (async () => {
              try {
                if (picked.ids.length > 0) {
                  await Promise.all(picked.ids.map((id) => cancelAssignment(id, owner)));
                  onAssignmentsChange((current) => current.filter((item) => !picked.ids.includes(item.assignedWorkoutId)));
                }
                setLocks((current) => {
                  const { [athleteId]: _mine, ...rest } = current;
                  return before ? { ...rest, [athleteId]: before } : rest;
                });
                if (batchId) {
                  await undoApproval(batchId, batchIds);
                } else {
                  showToast({ message: t('The suggestion is back.'), tone: 'success' });
                  onReload();
                  void loadContext();
                }
              } catch (err) {
                showToast({ message: t('Could not undo: {message}', { message: toApiError(err).message }), tone: 'error' });
                onReload();
              }
            })();
          }
          : undefined,
      });
      return ids;
    } catch (err) {
      showToast({ message: t('Could not approve: {message}', { message: toApiError(err).message }), tone: 'error' });
      onReload();
      return [];
    } finally {
      setBusyIds((current) => current.filter((id) => id !== athleteId));
    }
  }, [assignPicks, loadContext, locks, onAssignmentsChange, onReload, owner, proposalsFor, results, showToast, undoApproval, weekStart]);

  /** "Approve and schedule" in the race-day editor: only that day's warm-up and race, as the coach left them. */
  const approveRace = useCallback(async (athleteId: string, plan: RaceDayPlan) => {
    const athlete = contextByAthlete.get(athleteId);
    const runs = athlete ? withRaceProposals(athleteId, toRaceApplyRuns(plan, resolveEasyTarget(athlete).target)) : [];
    if (runs.length === 0) return false;
    setBusyIds((current) => [...current, athleteId]);
    try {
      const response = await applyWeekAutofill({ ...owner, weekStart, athletes: [{ athleteId, runs }] });
      const created = response.items ?? [];
      onAssignmentsChange((current) => {
        const known = new Set(current.map((item) => item.assignedWorkoutId));
        return [...current, ...created.filter((item) => !known.has(item.assignedWorkoutId))];
      });
      dropLocks([athleteId], plan.date);
      const batchId = response.assignmentBatchId ?? null;
      const createdIds = created.map((item) => item.assignedWorkoutId);
      showToast({
        message: t('The race plan of {day} was scheduled.', { day: formatDayLabel(plan.date) }),
        tone: 'success',
        onUndo: batchId ? () => void undoApproval(batchId, createdIds) : undefined,
      });
      return true;
    } catch (err) {
      showToast({ message: t('Could not approve: {message}', { message: toApiError(err).message }), tone: 'error' });
      onReload();
      return false;
    } finally {
      setBusyIds((current) => current.filter((id) => id !== athleteId));
    }
  }, [contextByAthlete, dropLocks, onAssignmentsChange, onReload, owner, showToast, undoApproval, weekStart, withRaceProposals]);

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
    raceGhosts,
    replacing,
    busyIds,
    restDaysFor,
    saveTarget,
    setRestDay,
    editRacePlan,
    raceEditOf: (athleteId: string, date: string): RaceDayEdit | undefined => locks[athleteId]?.races?.[date],
    deleteSuggestionDay,
    moveSuggestion,
    moveTargets,
    toggleRebalance,
    rebalancing: rebalance,
    cancelSuggestions,
    approve,
    approveRun,
    editRun,
    approveRace,
    setMode,
    modes,
    editQuality,
    rejectWeeks,
    rejectDay,
    /** The suggestion just rejected, waiting for the coach's reason (RejectReasonSheet); null when none. */
    rejectReason,
    clearRejectReason: () => setRejectReason(null),
    restoreRejections,
    reloadContext: loadContext,
    mergeAthletes,
  };
}

export type WeekAutofillApi = ReturnType<typeof useWeekAutofill>;

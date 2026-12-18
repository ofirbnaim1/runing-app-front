import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, Loader2, X } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import { applyWeekAutofill, assignPlannedWorkout, assignWorkoutTemplate, cancelAssignment, sendGarminPending, updateAssignmentContent } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, AssignmentAthleteAdjustment, CreateWorkoutAssignmentRequest, WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import type { AutofillSuggestion } from './week-autofill';
import { cn } from '../ui/utils';
import { BottomSheet } from '../ui/bottom-sheet';
import { useIsDesktopShell } from '../shell/ShellSlots';
import { formatDayLabel } from '../planning/schedule-weeks';
import { toPlanSteps } from '../planning/workout-builder-state';
import { liveWorkoutCode, normalizeWorkoutType } from '../planning/workout-code';
import { WORKOUT_TYPE_LABELS } from '../planning/library-folders';
import { blocksCode, blocksToSteps, stepsToBlocks, type WorkoutBlock } from '../planning/workout-blocks';
import { LibraryRailBrowser, blankRailSource, type RailSource } from '../planning/LibraryRailBrowser';
import { sameCodeTemplate, saveWorkoutToLibrary } from '../planning/library-save';
import { describeWorkout } from '../planning/workout-description';
import { readLibraryDraft, writeLibraryDraft } from '../planning/library-draft';
import type { CoachBoardAthlete } from './board-grid';
import { createPendingAssignment, removeAssignments, resolvePending } from './board-drop';
import { applySendResults, mergeSendResponse, shouldContinueSending, type SendRunState } from './garmin-bulk';
import { buildAssignFlowPath, type AssignFlowPreset } from '../planning/assign-athlete-link';
import { isOnAthleteWatch, replaceAssignment as mergeAssignment } from '../planning/assignment-edit';
import { describeReplaced, duplicateSource, templateContentPayload } from './board-actions';
import { AssignFlowEdit } from './AssignFlowEdit';
import { AssignFlowReview, AssignPartsTable, type ReviewAthlete } from './AssignFlowReview';
import { AssignFlowDatePhone, AssignPendingSheet, type AssignTile } from './AssignFlowDatePhone';
import { estimateLeaf, estimateWorkoutForAthlete, FEEL_LABELS, feelWordOf, runsByFeel, type AthletePaceContext } from './athlete-estimate';
import { formatApproxTotal } from '../planning/builder-structure';
import { weekKmText } from './mobile-board';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import { chipTag, mainSets, weekQuality, type PendingEntry } from './assign-flow';
import { boardRunsByAthlete, catalogEntry, cellTemplate } from './assign-families';
import { scrollPageTo } from '../../navigation/pageScroll.ts';

// The assign flow (approved sketch, 2026-10-31), one flow for every way in, the same on desktop and phone:
// בחירה · עריכה · ספורטאים · תאריך. Each entry opens at the first step it does not already know (a Library row at
// "עריכה", a board day's "+" at "בחירה" with the athlete and the day chosen); a skipped step still shows and can be
// changed. Every step reached can be tapped, and "חזרה" goes back one step without losing anything, or out to where
// the flow was opened from. A changed or new workout reaches the Library only on "שיבוץ". Saved workouts wait on the
// board as "ממתין לשליחה"; the summary lists only what this "שיבוץ" placed and can send it, and the board's
// "שליחה ל־Garmin" sends the rest (one list: the board's). Easy and recovery runs are board runs: they go
// on the board, not in the Library. The workout card's "החלפת אימון" opens it at "בחירה" for that athlete and day (the
// new workout takes the old one's place), and "שכפול" at "ספורטאים" with the original marked (any day, any athletes).

type AssignmentsUpdater = (updater: (current: AssignedWorkout[]) => AssignedWorkout[]) => void;
type WeekPlan = { targetKm: number | null; targetIsProposal?: boolean; plannedQualityKm: number; plannedAutofillKm: number; unplannedKm: number };

export type AssignFlowProps = {
  owner: { clubId: string; coachEmail: string };
  weekStart: string;
  today: string;
  onWeekChange: (weekStart: string) => void;
  athletes: ReadonlyArray<CoachBoardAthlete>;
  groups: ReadonlyArray<{ groupId: string; name: string; memberAthleteIds?: ReadonlyArray<string> }>;
  assignments: AssignedWorkout[];
  /** The board's races, notes and away days and its suggestions (by board cell), so the date step shows the same week. */
  events?: ReadonlyArray<CalendarEvent>;
  ghosts?: ReadonlyMap<string, ReadonlyArray<AutofillSuggestion>>;
  onAssignmentsChange: AssignmentsUpdater;
  /** The Library, for step 1 (with the workouts the board filed this visit). */
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  /** A changed or new workout was filed in the Library on "שיבוץ" (its type's folder, when one was created). */
  onLibrarySaved?: (template: WorkoutTemplate, folder: WorkoutTemplateFolder | null) => void;
  /** The club's reference paces: the rail's level tags and the editor's times. */
  pace: AthletePaceContext;
  onUsed: (templateId: string) => void;
  weekPlan: (athleteId: string) => WeekPlan | null | undefined;
  notify: (message: string, tone: 'success' | 'error') => void;
  /** Out of the flow, to where it was opened from. */
  onClose: () => void;
  /** The workouts that were placed, by athlete and day (the board's suggestion on that day gives way to them). */
  onAssigned?: (placed: ReadonlyArray<{ athleteId: string; date: string }>) => void;
  /** `page`: inside the app frame. */
  layout?: 'overlay' | 'page';
  /** What the way in already knows: the workout, the athlete and the day, where it came from. */
  preset?: AssignFlowPreset | null;
};

type Step = 1 | 2 | 3 | 4;
/** `replace`: the new workout takes a board workout's place; `duplicate`: copies of a board workout. */
type FlowMode = 'assign' | 'replace' | 'duplicate';

/** The workout being assigned: a Library workout, a catalog shape or a new one (only a Library workout is filed). */
type FlowWorkout = {
  key: string;
  template: WorkoutTemplate;
  boardOnly: boolean;
  saved: boolean;
  blank: boolean;
  link: { templateId?: string; cellKey?: string; newType?: string };
};

const NO_EVENTS: ReadonlyArray<CalendarEvent> = [];
const NO_GHOSTS: ReadonlyMap<string, ReadonlyArray<AutofillSuggestion>> = new Map();

/** The editor's blocks for a workout and the codes it starts from: `startCode` tells a change (a new workout is always
 * one), `firstCode` tells whether the coach touched the blocks. */
function editStart(workout: FlowWorkout | null) {
  const blocks = workout ? stepsToBlocks(workout.template.steps as WorkoutStep[]) : null;
  const firstCode = workout && blocks ? blocksCode(workout.template.workoutType, blocks) : '';
  return { blocks, firstCode, startCode: workout?.blank ? '' : firstCode };
}

export function AssignFlow({
  owner, weekStart, today, onWeekChange, athletes, groups, assignments, events = NO_EVENTS, ghosts = NO_GHOSTS, onAssignmentsChange, templates,
  folders, onLibrarySaved, pace, onUsed, weekPlan, notify, onClose, onAssigned, layout = 'overlay', preset = null,
}: AssignFlowProps) {
  const presetAthlete = preset?.athleteId && athletes.some((athlete) => athlete.athleteId === preset.athleteId) ? preset.athleteId : '';
  // The board's marked athletes ("שיבוץ ל־N"), those still in the roster; otherwise everyone.
  const presetMarked = (preset?.athleteIds ?? []).filter((id) => athletes.some((athlete) => athlete.athleteId === id));
  const allAthletes = () => new Set(presetAthlete ? [presetAthlete] : presetMarked.length ? presetMarked : athletes.map((athlete) => athlete.athleteId));
  const phone = !useIsDesktopShell();
  // The card's החלפת אימון / שכפול: the board workout replaced or copied (a copy that becomes another workout is an assign).
  const [mode, setMode] = useState<FlowMode>(preset?.replace ? 'replace' : preset?.duplicate ? 'duplicate' : 'assign');
  const copyFlow = Boolean(preset?.duplicate);
  const target = mode === 'replace' ? assignments.find((item) => item.assignedWorkoutId === preset?.replace) ?? null : null;
  // Kept once found: the date step can move to another week, whose workouts no longer include the original.
  const [copied, setCopied] = useState<AssignedWorkout | null>(() => (preset?.duplicate ? assignments.find((item) => item.assignedWorkoutId === preset.duplicate) ?? null : null));
  const source = mode === 'duplicate' ? copied : null;
  // A board day's "+" (and a replace): the athlete and the day are chosen, so "שיבוץ" comes from the editor or the
  // athletes step. A copy goes on any day.
  const fixed = !copyFlow && Boolean(presetAthlete && preset?.date);
  const presetName = athletes.find((athlete) => athlete.athleteId === presetAthlete)?.name ?? '';
  const presetDay = preset?.date ? formatDayLabel(preset.date) : '';

  const fromSource = (source: RailSource): FlowWorkout => {
    if (source.template) {
      return { key: source.key, template: source.template, boardOnly: false, saved: true, blank: false, link: { templateId: source.template.templateId } };
    }
    if (source.base) {
      const { form, cell } = source.base;
      return { key: source.key, template: cellTemplate(form, cell, owner), boardOnly: Boolean(form.boardOnly), saved: false, blank: false, link: { cellKey: cell.key } };
    }
    const blank = { ...cellTemplate({ type: source.type }, { key: '', code: '', steps: source.steps }, owner), templateId: source.key, name: t('New workout') };
    return { key: source.key, template: blank, boardOnly: false, saved: false, blank: true, link: { newType: source.type } };
  };
  const fromTemplate = (found: WorkoutTemplate): FlowWorkout =>
    ({ key: `t:${found.templateId}`, template: found, boardOnly: false, saved: true, blank: false, link: { templateId: found.templateId } });
  // שכפול: the board workout as it is (its own version and notes); it reaches the Library only if it is changed.
  const fromAssignment = (found: AssignedWorkout): FlowWorkout => {
    const library = templates.find((item) => item.templateId === found.sourceTemplateId);
    const workoutType = found.workoutType || library?.workoutType || 'other';
    const base = library ?? cellTemplate({ type: workoutType }, { key: '', code: found.code ?? '', steps: [] }, owner);
    const kind = normalizeWorkoutType(workoutType);
    return {
      key: `a:${found.assignedWorkoutId}`,
      template: { ...base, name: found.name, code: found.code ?? '', workoutType, notes: found.notes ?? '', description: found.description ?? base.description, steps: found.resolvedSteps ?? [] },
      boardOnly: !found.sourceTemplateId && (kind === 'easy' || kind === 'recovery'),
      saved: Boolean(library),
      blank: false,
      link: {},
    };
  };
  // The workout the way in names: a catalog shape or a new one right away, a Library workout once the Library loads.
  const [initial] = useState<FlowWorkout | null>(() => {
    if (!preset) return null;
    if (preset.duplicate) {
      const found = assignments.find((item) => item.assignedWorkoutId === preset.duplicate);
      return found ? fromAssignment(found) : null;
    }
    if (preset.templateId) {
      const found = templates.find((item) => item.templateId === preset.templateId && item.status !== 'archived');
      return found ? fromTemplate(found) : null;
    }
    if (preset.cellKey) {
      const entry = catalogEntry(preset.cellKey);
      return entry
        ? { key: `f:${entry.form.id}`, template: cellTemplate(entry.form, entry.cell, owner), boardOnly: Boolean(entry.form.boardOnly), saved: false, blank: false, link: { cellKey: preset.cellKey } }
        : null;
    }
    return preset.newType ? fromSource(blankRailSource(templates, folders, preset.newType)) : null;
  });
  const firstStep: Step = preset?.duplicate ? 3 : initial || preset?.templateId ? 2 : 1;
  // A workout left mid-edit (another tab, then back) opens again with its change; the draft is this coach's, in this tab.
  const [draft] = useState(() => readLibraryDraft(owner.coachEmail).flow ?? null);
  const draftFor = (next: FlowWorkout | null) => (next && draft?.key === next.key ? draft : null);
  const editFor = (next: FlowWorkout | null) => {
    const start = editStart(next);
    const kept = draftFor(next);
    return kept?.blocks && start.blocks ? { ...start, blocks: kept.blocks } : start;
  };
  const [workout, setWorkout] = useState<FlowWorkout | null>(initial);
  const [edit, setEdit] = useState(() => editFor(initial));
  const [startKey, setStartKey] = useState(initial?.key ?? (preset?.templateId ? `t:${preset.templateId}` : preset?.duplicate ? `a:${preset.duplicate}` : ''));
  const [step, setStep] = useState<Step>(firstStep);
  const [hist, setHist] = useState<Step[]>([]);
  const [reached, setReached] = useState<Step>(firstStep);
  const [checked, setChecked] = useState<Set<string>>(allAthletes);
  // Each athlete's own version (step 3 "עריכה רק ל…"), in blocks.
  const [adjustments, setAdjustments] = useState<Map<string, WorkoutBlock[]>>(new Map());
  // The editor's notes for this assign; null = the workout's own notes, unchanged.
  const [notes, setNotes] = useState<string | null>(() => draftFor(initial)?.notes ?? null);
  // The coach's own description for this assign; null = the text the workout carries (or the app writes from the blocks).
  const [description, setDescription] = useState<string | null>(() => draftFor(initial)?.description ?? null);
  const [dayForAll, setDayForAll] = useState(copyFlow ? '' : preset?.date ?? '');
  const [overrides, setOverrides] = useState<Map<string, string>>(new Map());
  // The coach chose another workout, other athletes or other days (the editor's changes are told from the blocks).
  const [touched, setTouched] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  // The roster may arrive after the flow opens: start with everyone (or the board day's athlete) once it does.
  const roster = athletes.length;
  useEffect(() => {
    if (roster > 0) setChecked((current) => (current.size === 0 ? allAthletes() : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, presetAthlete]);
  const [saving, setSaving] = useState(false);
  // What the last "שיבוץ" placed: the summary lists it and sends it. Everything else waiting is on the board.
  const [pending, setPending] = useState<PendingEntry[]>([]);
  const [sending, setSending] = useState(false);
  const [summary, setSummary] = useState<'saved' | null>(null);

  // A Library workout named by the link, once the Library loads; one that is no longer there (archived, deleted)
  // leaves the coach at "בחירה".
  const presetDone = useRef(false);
  useEffect(() => {
    if (presetDone.current || !preset?.templateId || workout) return;
    const found = templates.find((item) => item.templateId === preset.templateId && item.status !== 'archived');
    if (found) {
      presetDone.current = true;
      const next = fromTemplate(found);
      setWorkout(next);
      setEdit(editFor(next));
      setNotes(draftFor(next)?.notes ?? null);
      setDescription(draftFor(next)?.description ?? null);
    } else if (templates.length > 0) {
      presetDone.current = true;
      setStep(1);
      setReached(1);
    }
  }, [preset, templates, workout]);
  // The board workout to copy, once the week's workouts load; one that is gone leaves the coach at "בחירה".
  const copyDone = useRef(false);
  useEffect(() => {
    if (copyDone.current || !preset?.duplicate || workout) return;
    const found = assignments.find((item) => item.assignedWorkoutId === preset.duplicate);
    if (found) {
      copyDone.current = true;
      setCopied(found);
      const next = fromAssignment(found);
      setWorkout(next);
      setEdit(editFor(next));
      setNotes(draftFor(next)?.notes ?? null);
      setDescription(draftFor(next)?.description ?? null);
    } else if (assignments.length > 0) {
      copyDone.current = true;
      setMode('assign');
      setStep(1);
      setReached(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, assignments, workout]);

  // Another week: the days of the old one no longer apply (the board day it was opened from belongs to its own week).
  const [firstWeek] = useState(weekStart);
  useEffect(() => {
    if (weekStart === firstWeek) return;
    setDayForAll('');
    setOverrides(new Map());
  }, [firstWeek, weekStart]);

  // The workout as the editor leaves it: a change takes the blocks' steps, and their code as its name.
  const workoutType = workout?.template.workoutType ?? '';
  const liveCode = workout ? (edit.blocks ? blocksCode(workoutType, edit.blocks) : liveWorkoutCode(workout.template)) : '';
  const changed = Boolean(workout && edit.blocks && liveCode !== edit.startCode);
  const code = workout ? (!changed && !workout.blank ? liveWorkoutCode(workout.template) : liveCode) : '';
  const template = useMemo<WorkoutTemplate | null>(() => {
    if (!workout) return null;
    if (!changed || !edit.blocks) return workout.template;
    return { ...workout.template, steps: blocksToSteps(edit.blocks), code, name: code };
  }, [changed, code, edit.blocks, workout]);
  const duplicateName = changed ? sameCodeTemplate(templates, liveCode)?.name ?? null : null;
  // Notes start empty: the Library workout's notes are only a suggestion the coach approves. A שכפול starts empty
  // too, with no suggestion: the original's notes were written for its own athlete (owner 2026-12-18).
  const ownNotes = workout?.key.startsWith('a:') ?? false;
  const libraryNotes = (workout?.template.notes ?? '').trim();
  const baseNotes = '';
  const suggestedNotes = ownNotes ? '' : libraryNotes;
  const notesText = notes ?? baseNotes;
  const notesChanged = notes !== null && notes.trim() !== baseNotes.trim();
  // The description the athlete and the watch read: the workout's own while it is unchanged, otherwise the text the
  // app writes from the blocks (a Library workout with the same code keeps its own). An easy run on the board has none.
  const autoDescription = useMemo(() => {
    if (!workout || workout.boardOnly) return '';
    const own = (workout.template.description ?? '').trim();
    if (!changed && (workout.saved || ownNotes) && own) return own;
    const same = changed ? (sameCodeTemplate(templates, liveCode)?.description ?? '').trim() : '';
    return same || describeWorkout(workoutType, edit.blocks);
  }, [changed, edit.blocks, liveCode, ownNotes, templates, workout, workoutType]);
  const descriptionText = description ?? autoDescription;
  const descriptionChanged = description !== null && description.trim() !== autoDescription.trim();
  const edited = Boolean(workout && ((edit.blocks && liveCode !== edit.firstCode) || notesChanged || descriptionChanged));
  const dirty = touched || edited || adjustments.size > 0;
  // The change outlives leaving the flow; "שיבוץ" and "Leave without assigning" end it, an untouched workout clears it.
  useEffect(() => {
    if (summary) writeLibraryDraft(owner.coachEmail, { flow: null });
    else if (workout) writeLibraryDraft(owner.coachEmail, { flow: edited ? { key: workout.key, blocks: edit.blocks, notes, description } : null });
  }, [description, edit.blocks, edited, notes, owner.coachEmail, summary, workout]);

  const reviewAthletes = useMemo<ReviewAthlete[]>(() => athletes.map((athlete) => {
    const week = weekPlan(athlete.athleteId);
    return {
      athleteId: athlete.athleteId,
      name: athlete.name,
      pace: athlete.pace,
      weekKm: week ? Math.round((week.plannedQualityKm + week.plannedAutofillKm + week.unplannedKm) * 10) / 10 : null,
      targetKm: week?.targetKm ?? null,
      targetIsProposal: week?.targetIsProposal,
      quality: weekQuality(assignments, athlete.athleteId, weekStart),
    };
  }), [assignments, athletes, weekPlan, weekStart]);

  const chosen = useMemo(() => athletes.filter((athlete) => checked.has(athlete.athleteId)), [athletes, checked]);
  // The board day's athlete's own paces in the editor and the rail; the club's otherwise.
  // Step 2 shows the paces of whoever it is for: the board day's athlete, or up to 3 already checked (before "שיבוץ").
  const pacesTargets = fixed
    ? athletes.filter((athlete) => athlete.athleteId === presetAthlete)
    : chosen.length <= 3 ? chosen : [];
  const editPace = (fixed && athletes.find((athlete) => athlete.athleteId === presetAthlete)?.pace) || pace;
  // The rail's km: the board day's athlete alone, else the athletes checked, else the whole club (a range).
  const railKmPaces = useMemo(() => {
    const who = fixed ? athletes.filter((athlete) => athlete.athleteId === presetAthlete) : chosen.length ? chosen : athletes;
    return who.map((athlete) => athlete.pace).filter((one): one is AthletePaceContext => Boolean(one));
  }, [fixed, athletes, presetAthlete, chosen]);

  // The date step: each chosen athlete's own version of the workout (code, km, main pace) and week km.
  const phoneTiles = useMemo(() => {
    const tiles = new Map<string, AssignTile>();
    if (!template) return tiles;
    chosen.forEach((athlete) => {
      const own = adjustments.get(athlete.athleteId);
      const steps = own ? blocksToSteps(own) : template.steps;
      const context = athlete.pace ?? { anchors: null };
      const estimate = estimateWorkoutForAthlete(steps, context);
      const work = mainSets(steps)[0]?.work;
      // A main set run by feel shows its word ("מהיר"), never the pace estimated behind it.
      const feel = work ? feelWordOf(work.plannedNotes) : null;
      const value = feel ? null : (work ? estimateLeaf(work, context).pace : null) ?? estimate.avgPace;
      tiles.set(athlete.athleteId, {
        code: chipTag({ code: own ? blocksCode(workoutType, own) : liveWorkoutCode(template), name: template.name }),
        km: estimate.meters ? formatApproxTotal(formatPlannedDistance(estimate.meters / 1000), runsByFeel(steps)) : '',
        pace: feel ? t(FEEL_LABELS[feel]) : value ? formatPace(value) : '',
      });
    });
    return tiles;
  }, [adjustments, chosen, template, workoutType]);
  const phoneWeekKm = useMemo(() => new Map(athletes.map((athlete) => [athlete.athleteId, weekKmText(weekPlan(athlete.athleteId))])), [athletes, weekPlan]);
  const dateOf = (athleteId: string) => overrides.get(athleteId) ?? dayForAll;

  // The link follows the workout chosen, so a reload opens the same one (and the workout it replaces or copies).
  const replaceUrl = (next: FlowWorkout | null, as: FlowMode = mode) => {
    try {
      window.history.replaceState(window.history.state, '', buildAssignFlowPath({
        week: weekStart, ...(next?.link ?? {}),
        ...(as === 'replace' ? { replace: preset?.replace } : as === 'duplicate' ? { duplicate: preset?.duplicate } : {}),
        athleteId: preset?.athleteId, athleteIds: preset?.athleteIds, date: copyFlow ? undefined : preset?.date, from: preset?.from, back: preset?.back,
      }));
    } catch {
      /* The flow keeps its own state; only a reload would open the first workout again. */
    }
  };

  // Steps: every one reached can be opened again; "חזרה" retraces them, and from the first one it leaves the flow.
  // The date step's "עריכה רק ל{name}" opens it at ספורטאים, once.
  const [layerFor, setLayerFor] = useState('');
  useEffect(() => {
    if (step === 3 && layerFor) setLayerFor('');
  }, [layerFor, step]);
  const goStep = (n: Step) => {
    if (n === step) return;
    const at = hist.indexOf(n);
    setHist(at >= 0 ? hist.slice(0, at) : [...hist, step]);
    setStep(n);
    setReached((current) => (n > current ? n : current));
  };
  // Each step opens at its top: the phone scrolls the page, the desktop the flow's body.
  const bodyRef = useRef<HTMLElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    scrollPageTo(0);
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step]);
  const leave = () => (dirty ? setConfirmExit(true) : onClose());
  const back = () => {
    if (hist.length === 0) {
      leave();
      return;
    }
    setStep(hist[hist.length - 1]);
    setHist(hist.slice(0, -1));
  };

  const choose = (source: RailSource) => {
    const next = fromSource(source);
    if (next.key !== workout?.key) {
      // Another workout instead of the copy: an assign for the athletes checked.
      const nextMode = mode === 'duplicate' ? 'assign' : mode;
      setMode(nextMode);
      setWorkout(next);
      setEdit(editStart(next));
      setAdjustments(new Map());
      setNotes(null);
      setDescription(null);
      if (next.key !== startKey) setTouched(true);
      replaceUrl(next, nextMode);
    }
    goStep(2);
  };

  // Easy and recovery runs: one board run per athlete and day, through the week plan (they wait for Garmin like the rest).
  const saveBoardRuns = async (targets: ReadonlyArray<CoachBoardAthlete>) => {
    if (!template) return;
    const runs = boardRunsByAthlete(template, targets.map((athlete) => {
      const own = adjustments.get(athlete.athleteId);
      const ownCode = own ? blocksCode(workoutType, own) : undefined;
      return {
        athleteId: athlete.athleteId,
        date: dateOf(athlete.athleteId),
        steps: own ? blocksToSteps(own) : undefined,
        name: ownCode,
        code: ownCode,
      };
    }));
    setSaving(true);
    try {
      const response = await applyWeekAutofill({ ...owner, weekStart, athletes: [...runs.entries()].map(([athleteId, list]) => ({ athleteId, runs: list })) });
      const items = response.items ?? [];
      onAssignmentsChange((current) => {
        const known = new Set(current.map((item) => item.assignedWorkoutId));
        return [...current, ...items.filter((item) => !known.has(item.assignedWorkoutId))];
      });
      if (items.length > 0) onAssigned?.(items.map((item) => ({ athleteId: item.athleteId, date: item.scheduledDate.slice(0, 10) })));
      setPending(items.map((item) => ({
        assignedWorkoutId: item.assignedWorkoutId,
        athleteId: item.athleteId,
        athleteEmail: item.athleteEmail,
        date: item.scheduledDate.slice(0, 10),
        name: item.name,
        weekStart,
      })));
      notify(targets.some((athlete) => athlete.garminConnected !== false)
        ? tn(items.length, '{name} placed on the board for {count} athlete · waiting to be sent to Garmin', '{name} placed on the board for {count} athletes · waiting to be sent to Garmin', { name: template.name })
        : tn(items.length, '{name} placed on the board for {count} athlete', '{name} placed on the board for {count} athletes', { name: template.name }), 'success');
    } catch (err) {
      notify(t('Could not schedule: {message}', { message: toApiError(err).message }), 'error');
      return;
    } finally {
      setSaving(false);
    }
    setSummary('saved');
  };

  // A changed, new or catalog workout is filed in the Library on "שיבוץ" (a Library workout with the same code is used
  // as it is); an easy or recovery run stays a board run.
  const fileWorkout = async (): Promise<WorkoutTemplate> => {
    if (!workout || !template) throw new Error(t('Choose a workout from the list'));
    if (workout.boardOnly || (workout.saved && !changed)) return template;
    const filed = await saveWorkoutToLibrary({ owner, templates, folders, workoutType: template.workoutType, code, notes: libraryNotes, steps: template.steps as WorkoutStep[] });
    onLibrarySaved?.(filed.template, filed.folder);
    return filed.template;
  };

  // החלפת אימון: the board workout takes the new content (this athlete's own version, if any), on the same day; on the
  // watch it is updated there, otherwise it waits for Garmin like a new one.
  const replaceTarget = async () => {
    if (!workout || !template) return;
    if (!target) {
      notify(t('Could not schedule: {message}', { message: t('The workout is no longer on the board') }), 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await fileWorkout();
      const own = adjustments.get(target.athleteId);
      const ownCode = own ? blocksCode(workoutType, own) : '';
      const steps = own ? toPlanSteps(blocksToSteps(own)) : changed && edit.blocks ? toPlanSteps(blocksToSteps(edit.blocks)) : saved.steps;
      const updated = await updateAssignmentContent(target.assignedWorkoutId, {
        ...templateContentPayload({ ...saved, notes: notesText.trim(), ...(descriptionChanged ? { description: descriptionText.trim() } : {}) }, owner),
        // This athlete's own version is described by its own steps, unless the coach wrote the text.
        ...(own ? { name: ownCode, code: ownCode, ...(descriptionChanged ? {} : { description: describeWorkout(workoutType, own) }) } : {}),
        steps,
      });
      onAssignmentsChange((current) => (updated?.assignedWorkoutId ? mergeAssignment(current, updated) : current));
      if (!workout.boardOnly) onUsed(saved.templateId);
      if (updated?.assignedWorkoutId && !isOnAthleteWatch(updated)) {
        setPending([{
          assignedWorkoutId: updated.assignedWorkoutId,
          athleteId: updated.athleteId,
          athleteEmail: updated.athleteEmail,
          date: updated.scheduledDate.slice(0, 10),
          name: updated.name,
          weekStart,
          replaced: true,
        }]);
      }
      notify(describeReplaced(target.name, updated?.name ?? saved.name), 'success');
    } catch (err) {
      notify(t('Could not replace {name}: {message}', { name: target.name, message: toApiError(err).message }), 'error');
      return;
    } finally {
      setSaving(false);
    }
    setSummary('saved');
  };

  // "שיבוץ": filed in the Library when needed, then assigned by day. A copy of an unchanged board workout comes from
  // where the original came from (its Library workout or its planned snapshot), with its own version and notes.
  const assign = async () => {
    if (!workout || !template || saving) return;
    if (chosen.length === 0) {
      notify(t('Check at least one athlete'), 'error');
      return;
    }
    if (mode === 'replace') {
      await replaceTarget();
      return;
    }
    const targets = chosen.filter((athlete) => dateOf(athlete.athleteId) >= today);
    if (targets.length === 0) return;
    const copy = mode === 'duplicate' && source && !changed ? duplicateSource(source) : null;
    if (workout.boardOnly && !copy) {
      await saveBoardRuns(targets);
      return;
    }
    setSaving(true);
    let saved: WorkoutTemplate;
    try {
      saved = copy ? workout.template : await fileWorkout();
    } catch (err) {
      setSaving(false);
      notify(t('Could not schedule: {message}', { message: toApiError(err).message }), 'error');
      return;
    }
    const byDate = new Map<string, string[]>();
    targets.forEach((athlete) => {
      const date = dateOf(athlete.athleteId);
      byDate.set(date, [...(byDate.get(date) ?? []), athlete.athleteId]);
    });
    const requests = [...byDate.entries()].map(([date, ids]) => ({
      date,
      ids,
      adjustments: ids.flatMap((id): AssignmentAthleteAdjustment[] => {
        const own = adjustments.get(id);
        if (own) {
          const ownCode = blocksCode(workoutType, own);
          // Its description follows its own steps, unless the coach wrote the text for this assign.
          return [{ athleteId: id, name: ownCode, code: ownCode, steps: toPlanSteps(blocksToSteps(own)), ...(descriptionChanged ? {} : { description: describeWorkout(workoutType, own) }) }];
        }
        // A copy of the coach's own version for the original athlete keeps that version.
        return copy && source?.isCustomized
          ? [{ athleteId: id, name: source.name, code: source.code ?? '', steps: toPlanSteps(source.resolvedSteps ?? []), ...(source.description ? { description: source.description } : {}) }]
          : [];
      }),
    }));
    if (!copy || copy.kind === 'template') onUsed(copy?.id ?? saved.templateId);
    const notesOverride = { notes: notesText.trim(), ...(descriptionChanged ? { description: descriptionText.trim() } : {}) };
    const post = (body: CreateWorkoutAssignmentRequest) => (copy?.kind === 'planned'
      ? assignPlannedWorkout(copy.id, body)
      : assignWorkoutTemplate(copy?.id ?? saved.templateId, body));
    const pendingSets = requests.map((request) => request.ids
      .map((athleteId) => createPendingAssignment({ templateId: saved.templateId, name: saved.name, athleteId, date: request.date })));
    onAssignmentsChange((current) => [...current, ...(pendingSets.flat() as unknown as AssignedWorkout[])]);
    const results = await Promise.allSettled(requests.map((request) => post({
      ...owner,
      scheduledDate: request.date,
      ...(request.ids.length > 1 ? { athleteIds: request.ids } : { athleteId: request.ids[0] }),
      ...(request.adjustments.length ? { adjustments: request.adjustments } : {}),
      ...notesOverride,
    })));
    const createdSets = results.map((result) => (result.status === 'fulfilled' ? result.value.items ?? [] : []));
    onAssignmentsChange((current) => pendingSets.reduce(
      (list, pendings, index) => pendings.reduce((acc, item, i) => resolvePending(acc, item.assignedWorkoutId, i === 0 ? createdSets[index] : []), list),
      current,
    ));
    const created = createdSets.flat();
    if (created.length > 0) onAssigned?.(created.map((item) => ({ athleteId: item.athleteId, date: item.scheduledDate.slice(0, 10) })));
    setPending(created.map((item) => ({
      assignedWorkoutId: item.assignedWorkoutId,
      athleteId: item.athleteId,
      athleteEmail: item.athleteEmail,
      date: item.scheduledDate.slice(0, 10),
      name: item.name,
      weekStart,
    })));
    setSaving(false);
    const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failure && created.length === 0) {
      notify(t('Could not schedule: {message}', { message: toApiError(failure.reason).message }), 'error');
      return;
    }
    if (failure) {
      notify(t('{count} scheduled, {failed} failed: {message}', { count: created.length, failed: targets.length - created.length, message: toApiError(failure.reason).message }), 'error');
    } else {
      // An athlete without Garmin sees the workout in the app right away: nothing waits for a Garmin send.
      notify(targets.some((athlete) => athlete.garminConnected !== false)
        ? tn(created.length, '{name} scheduled for {count} athlete · waiting to be sent to Garmin', '{name} scheduled for {count} athletes · waiting to be sent to Garmin', { name: saved.name })
        : tn(created.length, '{name} is scheduled for {count} athlete', '{name} is scheduled for {count} athletes', { name: saved.name }), 'success');
    }
    setSummary('saved');
  };

  // The step's main button: on to the next step, or "שיבוץ" once nothing is left to choose.
  const next = () => {
    if (!workout || !template) {
      notify(t('Choose a workout from the list'), 'error');
      return;
    }
    if (step === 1) {
      goStep(2);
    } else if (step === 2) {
      if (fixed) void assign(); else goStep(3);
    } else if (step === 3) {
      if (checked.size === 0) notify(t('Check at least one athlete'), 'error');
      else if (fixed) void assign();
      else goStep(4);
    } else {
      const missing = chosen.filter((athlete) => !dateOf(athlete.athleteId));
      if (missing.length) notify(t('A day is still missing for {names}', { names: missing.map((athlete) => athlete.name).join(', ') }), 'error');
      else void assign();
    }
  };

  // After "שיבוץ": "אימון נוסף לאותם ספורטאים" starts again at "בחירה", the athletes kept.
  const another = () => {
    setSummary(null);
    setPending([]);
    setMode('assign');
    setWorkout(null);
    setEdit(editStart(null));
    setStartKey('');
    setNotes(null);
    setDescription(null);
    setAdjustments(new Map());
    setDayForAll(copyFlow ? '' : preset?.date ?? '');
    setOverrides(new Map());
    setTouched(false);
    setHist([]);
    setStep(1);
    setReached(1);
    replaceUrl(null, 'assign');
  };

  const cancelPending = async (entry: PendingEntry) => {
    try {
      await cancelAssignment(entry.assignedWorkoutId, owner);
      setPending((current) => current.filter((item) => item.assignedWorkoutId !== entry.assignedWorkoutId));
      onAssignmentsChange((current) => removeAssignments(current, [entry.assignedWorkoutId]));
    } catch (err) {
      notify(t('Could not cancel: {message}', { message: toApiError(err).message }), 'error');
    }
  };

  const sendToGarmin = async () => {
    if (pending.length === 0) return;
    const dates = pending.map((entry) => entry.date).sort();
    const emails = [...new Set(pending.map((entry) => entry.athleteEmail).filter(Boolean))];
    setSending(true);
    let state: SendRunState = { results: [], skippedItems: [], remaining: 0 };
    const tried = new Set<string>();
    try {
      for (let round = 0; round < 50; round += 1) {
        const response = await sendGarminPending({ fromDate: dates[0], toDate: dates.at(-1), athleteEmails: emails });
        state = mergeSendResponse(state, response);
        const batch = response.results ?? [];
        const earlier = new Set(tried);
        batch.forEach((item) => tried.add(item.assignedWorkoutId));
        onAssignmentsChange((current) => applySendResults(current, batch, new Date().toISOString()));
        if (!shouldContinueSending(response, earlier)) break;
      }
    } catch (err) {
      notify(t('Could not send to Garmin: {message}', { message: toApiError(err).message }), 'error');
    }
    const sent = new Set(state.results.filter((result) => result.ok).map((result) => result.assignedWorkoutId));
    const failed = state.results.filter((result) => !result.ok).length;
    setPending((current) => current.filter((entry) => !sent.has(entry.assignedWorkoutId)));
    setSending(false);
    if (sent.size > 0 || failed > 0) {
      notify(failed > 0
        ? t('{sent} sent to Garmin, {failed} failed', { sent: sent.size, failed })
        : tn(sent.size, '{count} workout sent to Garmin', '{count} workouts sent to Garmin'), failed > 0 ? 'error' : 'success');
    }
  };

  const single = chosen.length === 1 ? chosen[0] : null;
  const singleDay = single ? dateOf(single.athleteId) : '';
  const finalLabel = mode === 'replace'
    ? t('Replace the workout of {name}', { name: presetName })
    : single
    ? (singleDay ? t('Assign to {name} · {day}', { name: single.name, day: formatDayLabel(singleDay) }) : t('Assign to {name}', { name: single.name }))
    : tn(chosen.length, 'Assign to {count} athlete', 'Assign to {count} athletes');
  const days = new Set(chosen.map((athlete) => dateOf(athlete.athleteId)));
  const dayValue = chosen.length === 0 || [...days].every((day) => !day) ? '—' : days.size === 1 ? formatDayLabel([...days][0]) : t('Per athlete');
  const type = normalizeWorkoutType(workoutType);
  const steps: Array<{ key: Step; label: string; value: string }> = [
    { key: 1, label: t('Choice'), value: workout ? (mode === 'duplicate' ? t('Duplicate') : type ? t(WORKOUT_TYPE_LABELS[type]) : code) : '—' },
    { key: 2, label: t('Edit'), value: workout ? (edited ? t('Edited') : t('Unchanged')) : '—' },
    { key: 3, label: t('Athletes'), value: single ? single.name : chosen.length ? tn(chosen.length, '{count} athlete', '{count} athletes') : '—' },
    { key: 4, label: t('Date'), value: dayValue },
  ];
  // A replace keeps the day of the workout it replaces.
  const can = (n: Step) => (mode !== 'replace' || n < 4) && (n === 1 || Boolean(workout && (n <= reached || (fixed && n >= 3))));
  const title = mode === 'replace' ? t('Replace workout') : mode === 'duplicate' ? t('Duplicate workout') : t('Schedule a workout');
  const sourceName = source ? athletes.find((athlete) => athlete.athleteId === source.athleteId)?.name ?? '' : '';
  const footer = (primary: ReactNode) => (
    <div className="g-af-footer g-af-flow-footer">
      <button type="button" className="g-btn" onClick={back} data-testid="assign-flow-back">{t('Back')}</button>
      {primary}
    </div>
  );

  return (
    <div
      className={cn('g-af-shell', layout === 'page' && 'is-page', phone ? 'is-phone' : 'is-desk')}
      {...(layout === 'page' ? { role: 'region' } : { role: 'dialog', 'aria-modal': true })}
      aria-label={title}
      data-testid="assign-flow"
      data-mode={mode}
    >
      <header className="g-af-header">
        <div className="g-af-title">
          <h1>{title}</h1>
          {/* The week sits in the date step, next to the days it changes; a board day's "+" names its day here, a copy its original. */}
          {fixed && presetName ? <span className="g-af-for" data-testid="assign-flow-for">{t('For {name} · {day}', { name: presetName, day: presetDay })}</span> : null}
          {source ? (
            <span className="g-af-for" data-testid="assign-flow-for">{t('From the workout of {name} · {day}', { name: sourceName, day: formatDayLabel(source.scheduledDate.slice(0, 10)) })}</span>
          ) : null}
          {/* Out of the flow once a step was left behind ("חזרה" does it from the first step). */}
          {hist.length > 0 ? (
            <button type="button" className="g-btn g-btn-sm g-af-head-close" onClick={leave} aria-label={t('Close')} title={t('Close')} data-testid="assign-flow-close"><X size={15} /></button>
          ) : null}
        </div>
        <ol className="g-af-stepper-bar">
          {steps.map((item, index) => {
            const open = can(item.key);
            const state = item.key === step ? 'current' : item.key < step || (open && item.value !== '—') ? 'done' : 'next';
            return (
              <li key={item.key} className={cn('g-af-step', `is-${state}`)}>
                {index > 0 ? <ChevronLeft size={14} className="g-af-step-sep" aria-hidden="true" /> : null}
                <button type="button" disabled={!open} onClick={() => goStep(item.key)} aria-current={state === 'current' ? 'step' : undefined} data-testid={`assign-flow-step-${item.key}`}>
                  <span className="g-af-step-dot">{state === 'done' ? <Check size={13} /> : item.key}</span>
                  <span className="g-af-step-text">
                    <b>{item.label}</b>
                    {!phone && open && item.value !== '—' ? <small>{item.value}</small> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </header>

      <main className="g-af-body" ref={bodyRef}>
        {step === 1 ? (
          <>
            {fixed && presetName ? <p className="g-af-pick-for g-small g-muted">{t('Choose a workout for {name} · {day}', { name: presetName, day: presetDay })}</p> : null}
            <LibraryRailBrowser templates={templates} folders={folders} phone={phone} pace={editPace} kmPaces={railKmPaces} onPick={choose} pickedKey={workout?.key} />
            {footer(null)}
          </>
        ) : null}
        {step === 2 && workout && template ? (
          <>
            <AssignFlowEdit
              scope={fixed ? t('For {name} · {day}', { name: presetName, day: presetDay }) : t('For everyone you check in the next step')}
              code={code}
              workoutType={workoutType}
              steps={template.steps as WorkoutStep[]}
              blocks={edit.blocks}
              onBlocksChange={(blocks: WorkoutBlock[]) => setEdit((current) => ({ ...current, blocks }))}
              duplicateName={duplicateName}
              pace={editPace}
              paceName={fixed ? presetName : undefined}
              notes={notesText}
              onNotesChange={setNotes}
              suggestedNotes={suggestedNotes}
              {...(workout.boardOnly ? {} : { description: descriptionText, autoDescription, onDescriptionChange: setDescription })}
              tips={workout.template.coachTips}
              athletePaces={pacesTargets.length ? (
                <section className="g-af-edit-paces" aria-label={t('Athlete paces')} data-testid="assign-flow-edit-paces">
                  <b className="g-af-peek-title">
                    {pacesTargets.length === 1 ? t('Paces of {name}', { name: pacesTargets[0].name }) : t('Paces per athlete')}
                  </b>
                  <AssignPartsTable
                    steps={template.steps}
                    sections={[{ key: 'targets', name: '', members: pacesTargets.map((athlete) => ({ athleteId: athlete.athleteId, name: pacesTargets.length > 1 ? athlete.name : '', steps: template.steps, pace: athlete.pace })) }]}
                    cards
                    testIds={{ row: 'assign-flow-edit-paces-row' }}
                  />
                </section>
              ) : null}
            />
            {footer(
              <button type="button" className="g-btn g-btn-accent" disabled={saving} onClick={next} data-testid="assign-flow-next">
                {saving ? <Loader2 size={14} className="animate-spin" /> : null}
                {fixed ? finalLabel : t('Continue to the athletes')}
              </button>,
            )}
          </>
        ) : null}
        {step === 3 && template ? (
          <AssignFlowReview
            template={template}
            workoutType={workoutType}
            blocks={edit.blocks}
            athletes={mode === 'replace' ? reviewAthletes.filter((athlete) => athlete.athleteId === presetAthlete) : reviewAthletes}
            groups={groups}
            checked={checked}
            onCheckedChange={(nextChecked) => {
              if (mode === 'replace' && !nextChecked.has(presetAthlete)) {
                notify(t('In a replace only the workout of {name} changes', { name: presetName }), 'error');
                return;
              }
              setTouched(true);
              setChecked(nextChecked);
            }}
            quickPick={mode !== 'replace'}
            hint={mode === 'duplicate' ? t('Who gets the copy? You can check other athletes too. Tap an athlete to see their paces.') : undefined}
            sourceId={source?.athleteId}
            adjustments={adjustments}
            onAdjust={(athleteId, blocks) => {
              setAdjustments((current) => {
                const nextMap = new Map(current);
                if (blocks) nextMap.set(athleteId, blocks); else nextMap.delete(athleteId);
                return nextMap;
              });
              // Saving for one athlete means they get it: checked, and told so.
              if (!checked.has(athleteId)) {
                setTouched(true);
                setChecked(new Set([...checked, athleteId]));
              }
              notify(t('Saved only for {name}', { name: athletes.find((athlete) => athlete.athleteId === athleteId)?.name ?? '' }), 'success');
            }}
            onContinue={next}
            continueLabel={fixed ? finalLabel : undefined}
            onBack={back}
            busy={saving}
            openLayerFor={layerFor || undefined}
          />
        ) : null}
        {step === 4 && template ? (
          <AssignFlowDatePhone
            weekStart={weekStart}
            today={today}
            athletes={chosen}
            assignments={assignments}
            events={events}
            ghosts={ghosts}
            groups={groups}
            workoutType={template.workoutType}
            chipLabel={chipTag({ code: liveWorkoutCode(template), name: template.name })}
            dayForAll={dayForAll}
            onDayForAll={(date) => {
              setTouched(true);
              setDayForAll(date);
            }}
            overrides={overrides}
            onOverride={(athleteId, date) => {
              setTouched(true);
              setOverrides((current) => {
                const nextMap = new Map(current);
                if (date) nextMap.set(athleteId, date); else nextMap.delete(athleteId);
                return nextMap;
              });
            }}
            saving={saving}
            onSave={next}
            saveLabel={finalLabel}
            onBack={back}
            onWeekChange={onWeekChange}
            tiles={phoneTiles}
            weekKm={phoneWeekKm}
            paces={(athleteId) => {
              const athlete = chosen.find((item) => item.athleteId === athleteId);
              const own = adjustments.get(athleteId);
              return (
                <AssignPartsTable
                  steps={template.steps}
                  sections={[{ key: 'one', name: '', members: [{ athleteId, name: '', steps: own ? blocksToSteps(own) : template.steps, pace: athlete?.pace }] }]}
                  cards
                />
              );
            }}
            onEditOnly={edit.blocks ? (athleteId) => { setLayerFor(athleteId); goStep(3); } : undefined}
          />
        ) : null}
      </main>
      {/* A bottom sheet on the phone, a centered dialog on desktop; closing it after a save is "another workout". */}
      <AssignPendingSheet
        open={summary !== null}
        onOpenChange={(open) => { if (!open) another(); }}
        title={mode === 'replace' && summary === 'saved' ? t('The workout was replaced') : undefined}
        pending={pending}
        names={new Map(athletes.map((athlete) => [athlete.athleteId, athlete.name]))}
        onCancelPending={(entry) => void cancelPending(entry)}
        sending={sending}
        onSendGarmin={() => void sendToGarmin()}
        onAnother={another}
        onBackToBoard={() => { setSummary(null); onClose(); }}
      />
      <BottomSheet
        open={confirmExit}
        onOpenChange={setConfirmExit}
        size="sm"
        title={t('Leave the assign?')}
        description={t('The workout is not assigned yet, and your edit will be lost')}
        data-testid="assign-flow-exit-confirm"
        footer={(
          <>
            <button type="button" className="g-btn" onClick={() => setConfirmExit(false)}>{t('Keep assigning')}</button>
            <button type="button" className="g-btn g-btn-danger" onClick={() => { setConfirmExit(false); writeLibraryDraft(owner.coachEmail, { flow: null }); onClose(); }} data-testid="assign-flow-exit-leave">{t('Leave without assigning')}</button>
          </>
        )}
      />
    </div>
  );
}


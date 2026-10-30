import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import { applyWeekAutofill, assignWorkoutTemplate, cancelAssignment, createWorkoutTemplate, deleteWorkoutTemplate, getWorkoutTemplatesLastScheduled, sendGarminPending } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, AssignmentAthleteAdjustment, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import type { AutofillSuggestion } from './week-autofill';
import { cn } from '../ui/utils';
import { useIsDesktopShell } from '../shell/ShellSlots';
import { formatWeekRange } from '../planning/assignment-board';
import { shiftWeeks } from '../planning/schedule-weeks';
import { toPlanSteps } from '../planning/workout-builder-state';
import { CellBuilderDialog } from '../planning/CellBuilderDialog';
import { liveWorkoutCode } from '../planning/workout-code';
import type { CoachBoardAthlete } from './board-grid';
import { createPendingAssignment, removeAssignments, resolvePending } from './board-drop';
import { applySendResults, mergeSendResponse, shouldContinueSending, type SendRunState } from './garmin-bulk';
import { EMPTY_SELECTION, FamilyBrowser, type BrowserSelection } from '../planning/FamilyBrowser';
import type { CellChoice } from '../planning/FamilyMatrixPane';
import type { AssignFlowPreset } from '../planning/assign-athlete-link';
import { AssignFlowReview, type ReviewAthlete } from './AssignFlowReview';
import { AssignFlowDate } from './AssignFlowDate';
import { AssignFlowDatePhone, AssignPendingSheet, type AssignTile } from './AssignFlowDatePhone';
import { estimateLeaf, estimateWorkoutForAthlete } from './athlete-estimate';
import { weekKmText } from './mobile-board';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import {
  adjustedCode,
  adjustedName,
  applyAdjustment,
  chipTag,
  editableShape,
  lastUseByTemplate,
  mainSets,
  referencePace,
  weekQuality,
  type AdjustmentFields,
  type PendingEntry,
} from './assign-flow';
import {
  boardCellTemplate,
  boardRunsByAthlete,
  cellTemplate,
  fitsThisWeek,
  isCellTemplate,
  isOnceTemplate,
  medianRemainingKm,
  onceTemplate,
  templateUsage,
  typeFolderId,
  type ScheduledHistoryItem,
} from './assign-families';

// The assign flow (desktop): a full screen over the board in three steps — pick a workout in the Library's families
// (a cell nobody saved yet is created on the way), check the athletes and their paces (✎ gives one athlete their own
// version), pick the day. Saved workouts wait as pending; they go to Garmin together, for any number of weeks, from
// step 3 (or later from the board). Easy and recovery cells are board runs: they go on the board, not in the Library.

type AssignmentsUpdater = (updater: (current: AssignedWorkout[]) => AssignedWorkout[]) => void;
type WeekPlan = { targetKm: number | null; plannedQualityKm: number; plannedAutofillKm: number; unplannedKm: number };

export type AssignFlowProps = {
  owner: { clubId: string; coachEmail: string };
  weekStart: string;
  today: string;
  onWeekChange: (weekStart: string) => void;
  athletes: ReadonlyArray<CoachBoardAthlete>;
  groups: ReadonlyArray<{ groupId: string; name: string; memberAthleteIds?: ReadonlyArray<string> }>;
  assignments: AssignedWorkout[];
  /** The board's races, notes and away days and its suggestions (by board cell), so step 3 shows the same week. */
  events?: ReadonlyArray<CalendarEvent>;
  ghosts?: ReadonlyMap<string, ReadonlyArray<AutofillSuggestion>>;
  onAssignmentsChange: AssignmentsUpdater;
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: WorkoutTemplateFolder[];
  favorites: ReadonlySet<string>;
  onUsed: (templateId: string) => void;
  weekPlan: (athleteId: string) => WeekPlan | null | undefined;
  onNewWorkout: () => void;
  notify: (message: string, tone: 'success' | 'error') => void;
  onClose: () => void;
  /** `page`: the coach's שיבוץ tab, inside the app frame (no close; scheduling starts the next workout). */
  layout?: 'overlay' | 'page';
  /** Opened from the Library (a workout: straight to step 2) or from a board day (one athlete on that day). */
  preset?: AssignFlowPreset | null;
};

type Step = 1 | 2 | 3;

const NO_EVENTS: ReadonlyArray<CalendarEvent> = [];
const NO_GHOSTS: ReadonlyMap<string, ReadonlyArray<AutofillSuggestion>> = new Map();

export function AssignFlow({
  owner, weekStart, today, onWeekChange, athletes, groups, assignments, events = NO_EVENTS, ghosts = NO_GHOSTS, onAssignmentsChange, templates, folders,
  favorites, onUsed, weekPlan, onNewWorkout, notify, onClose, layout = 'overlay', preset = null,
}: AssignFlowProps) {
  const presetAthlete = preset?.athleteId && athletes.some((athlete) => athlete.athleteId === preset.athleteId) ? preset.athleteId : '';
  const allAthletes = () => new Set(presetAthlete ? [presetAthlete] : athletes.map((athlete) => athlete.athleteId));
  const [presetCell] = useState(() => (preset?.cellKey && !preset.templateId ? boardCellTemplate(preset.cellKey, owner) : null));
  const [step, setStep] = useState<Step>(preset?.templateId || presetCell ? 2 : 1);
  const [selectedId, setSelectedId] = useState(preset?.templateId || presetCell?.templateId || '');
  // The open family and cell outlive "assign and continue", so the next workout starts where the last one was.
  const [browse, setBrowse] = useState<BrowserSelection>(EMPTY_SELECTION);
  const [cellWorkout, setCellWorkout] = useState<WorkoutTemplate | null>(presetCell);
  const [created, setCreated] = useState<WorkoutTemplate[]>([]);
  const [creating, setCreating] = useState(false);
  // "Edit" on a cell nobody saved yet: the builder, where the coach adds another set (e.g. 4×800 then 4×300).
  // `choice: null` is a new workout from scratch (the phone's "Other" tile).
  const [builderCell, setBuilderCell] = useState<{ choice: CellChoice | null } | null>(null);
  const phone = !useIsDesktopShell();
  const [checked, setChecked] = useState<Set<string>>(allAthletes);
  const [adjustments, setAdjustments] = useState<Map<string, AdjustmentFields>>(new Map());
  // Step 2's notes for this assign; null = the workout's own notes, unchanged.
  const [notes, setNotes] = useState<string | null>(null);
  const [dayForAll, setDayForAll] = useState(preset?.date ?? '');
  // The roster may arrive after the flow opens: start with everyone (or the board day's athlete) once it does.
  const roster = athletes.length;
  useEffect(() => {
    if (roster > 0) setChecked((current) => (current.size === 0 ? allAthletes() : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, presetAthlete]);
  const [overrides, setOverrides] = useState<Map<string, string>>(new Map());
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<PendingEntry[]>([]);
  const [sending, setSending] = useState(false);

  const library = useMemo(() => {
    const known = new Set(templates.map((template) => template.templateId));
    // A workout updated here (its description, from the builder) replaces the loaded copy.
    const fresh = new Map(created.map((template) => [template.templateId, template]));
    return [...templates.map((template) => fresh.get(template.templateId) ?? template), ...created.filter((template) => !known.has(template.templateId))]
      .filter((template) => template.status !== 'archived');
  }, [created, templates]);
  const template = (cellWorkout && cellWorkout.templateId === selectedId ? cellWorkout : library.find((item) => item.templateId === selectedId)) ?? null;
  const [history, setHistory] = useState<ScheduledHistoryItem[]>([]);
  useEffect(() => {
    let cancelled = false;
    getWorkoutTemplatesLastScheduled(owner.clubId)
      .then((response) => { if (!cancelled) setHistory(response.items ?? []); })
      .catch(() => { /* The board's own week still fills "last scheduled". */ });
    return () => { cancelled = true; };
  }, [owner.clubId]);
  const usage = useMemo(() => templateUsage(history, lastUseByTemplate(assignments)), [assignments, history]);
  const reference = useMemo(() => referencePace(athletes), [athletes]);
  const suggested = useMemo(() => {
    const remaining = medianRemainingKm(athletes.map((athlete) => {
      const week = weekPlan(athlete.athleteId);
      return week ? { targetKm: week.targetKm, plannedKm: week.plannedQualityKm + week.plannedAutofillKm + week.unplannedKm } : null;
    }));
    return fitsThisWeek(library, remaining, usage, today);
  }, [athletes, library, today, usage, weekPlan]);

  // A Library workout that is no longer there (archived, deleted): back to choosing one.
  useEffect(() => {
    if (step !== 1 && selectedId && !template && templates.length > 0) setStep(1);
  }, [selectedId, step, template, templates.length]);

  // Another week: the days of the old one no longer apply (the board day it was opened from belongs to its own week).
  const [firstWeek] = useState(weekStart);
  useEffect(() => {
    if (weekStart === firstWeek) return;
    setDayForAll('');
    setOverrides(new Map());
  }, [firstWeek, weekStart]);

  const reviewAthletes = useMemo<ReviewAthlete[]>(() => athletes.map((athlete) => {
    const week = weekPlan(athlete.athleteId);
    return {
      athleteId: athlete.athleteId,
      name: athlete.name,
      pace: athlete.pace,
      weekKm: week ? Math.round((week.plannedQualityKm + week.plannedAutofillKm + week.unplannedKm) * 10) / 10 : null,
      targetKm: week?.targetKm ?? null,
      quality: weekQuality(assignments, athlete.athleteId, weekStart),
    };
  }), [assignments, athletes, weekPlan, weekStart]);

  const chosen = athletes.filter((athlete) => checked.has(athlete.athleteId));

  // The phone's date step: each chosen athlete's own version of the workout (code, km, main pace) and week km.
  const phoneTiles = useMemo(() => {
    const tiles = new Map<string, AssignTile>();
    if (!phone || !template) return tiles;
    chosen.forEach((athlete) => {
      const fields = adjustments.get(athlete.athleteId);
      const steps = fields ? applyAdjustment(template.steps, fields) : template.steps;
      const context = athlete.pace ?? { anchors: null };
      const estimate = estimateWorkoutForAthlete(steps, context);
      const work = mainSets(steps)[0]?.work;
      const pace = (work ? estimateLeaf(work, context).pace : null) ?? estimate.avgPace;
      tiles.set(athlete.athleteId, {
        code: chipTag({ code: fields ? adjustedCode(template, steps) : liveWorkoutCode(template), name: template.name }),
        km: estimate.meters ? formatPlannedDistance(estimate.meters / 1000) : '',
        pace: pace ? formatPace(pace) : '',
      });
    });
    return tiles;
  }, [adjustments, chosen, phone, template]);
  const phoneWeekKm = useMemo(() => new Map(athletes.map((athlete) => [athlete.athleteId, weekKmText(weekPlan(athlete.athleteId))])), [athletes, weekPlan]);
  const dateOf = (athleteId: string) => overrides.get(athleteId) ?? dayForAll;

  const pick = (next: WorkoutTemplate) => {
    if (next.templateId !== selectedId) {
      setAdjustments(new Map());
      setNotes(null);
    }
    setSelectedId(next.templateId);
  };

  // On the phone the next workout keeps the same athletes (the coach usually schedules a few for one group).
  const resetForNext = (keepAthletes = false) => {
    setSelectedId('');
    setCellWorkout(null);
    setAdjustments(new Map());
    setNotes(null);
    setOverrides(new Map());
    setDayForAll(presetAthlete ? preset?.date ?? '' : '');
    if (!keepAthletes) setChecked(allAthletes());
    // Back to every family, not the one just assigned: the next workout is usually another kind.
    setBrowse(EMPTY_SELECTION);
    setStep(1);
  };

  // A matrix cell nobody saved yet: filed in its type's folder and kept in the flow's own list until the board reloads.
  const createFromCell = async (choice: CellChoice): Promise<WorkoutTemplate | null> => {
    if (!choice.family.form) return null;
    setCreating(true);
    try {
      const saved = await createWorkoutTemplate({
        ...owner,
        clientRequestId: crypto.randomUUID(),
        name: choice.cell.code,
        code: choice.cell.code,
        notes: '',
        workoutType: choice.family.form.type,
        folderId: typeFolderId(folders, choice.family.form.type),
        steps: toPlanSteps(choice.cell.steps),
      });
      setCreated((current) => [...current, saved]);
      return saved;
    } catch (err) {
      notify(t('Could not create the workout: {message}', { message: toApiError(err).message }), 'error');
      return null;
    } finally {
      setCreating(false);
    }
  };

  const assignCell = async (choice: CellChoice) => {
    if (choice.template) {
      pick(choice.template);
      setCellWorkout(null);
      setStep(2);
      return;
    }
    if (choice.family.form?.boardOnly) {
      const stand = cellTemplate(choice.family.form, choice.cell, owner);
      setCellWorkout(stand);
      pick(stand);
      setStep(2);
      return;
    }
    const saved = await createFromCell(choice);
    if (!saved) return;
    notify(t('{name} was added to the Library', { name: saved.name }), 'success');
    pick(saved);
    setCellWorkout(null);
    setStep(2);
  };

  const pickTemplate = (next: WorkoutTemplate) => {
    pick(next);
    setCellWorkout(null);
    setStep(2);
  };

  const builderSaved = (saved: WorkoutTemplate, isNew: boolean) => {
    setCreated((current) => [...current.filter((item) => item.templateId !== saved.templateId), saved]);
    setBuilderCell(null);
    if (isNew) notify(t('{name} was added to the Library', { name: saved.name }), 'success');
    pick(saved);
    setCellWorkout(null);
    setStep(2);
  };

  // The stage editor's "continue without saving": a stand-in until step 3, where it is created, assigned and removed.
  const assignOnce = (choice: CellChoice) => {
    if (choice.template || !choice.family.form) {
      void assignCell(choice);
      return;
    }
    const stand = onceTemplate(choice.family.form, choice.cell, owner);
    setCellWorkout(stand);
    pick(stand);
    setStep(2);
  };

  const createOnce = async (stand: WorkoutTemplate): Promise<WorkoutTemplate | null> => {
    try {
      return await createWorkoutTemplate({
        ...owner,
        clientRequestId: crypto.randomUUID(),
        name: stand.name,
        code: stand.code,
        notes: stand.notes ?? '',
        description: stand.description ?? '',
        workoutType: stand.workoutType,
        folderId: '',
        steps: toPlanSteps(stand.steps),
      });
    } catch (err) {
      notify(t('Could not create the workout: {message}', { message: toApiError(err).message }), 'error');
      return null;
    }
  };

  // Easy and recovery runs: one board run per athlete and day, through the week plan (they wait for Garmin like the rest).
  const saveBoardRuns = async (targets: ReadonlyArray<CoachBoardAthlete>, andNext: boolean) => {
    if (!template) return;
    const shape = editableShape(template.steps);
    const runs = boardRunsByAthlete(template, targets.map((athlete) => {
      const fields = adjustments.get(athlete.athleteId);
      const steps = fields ? applyAdjustment(template.steps, fields) : undefined;
      return {
        athleteId: athlete.athleteId,
        date: dateOf(athlete.athleteId),
        steps,
        name: fields ? adjustedName(template.name, shape, fields) : undefined,
        code: steps ? adjustedCode(template, steps) : undefined,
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
      setPending((current) => [...current, ...items.map((item) => ({
        assignedWorkoutId: item.assignedWorkoutId,
        athleteId: item.athleteId,
        athleteEmail: item.athleteEmail,
        date: item.scheduledDate.slice(0, 10),
        name: item.name,
        weekStart,
      }))]);
      notify(targets.some((athlete) => athlete.garminConnected !== false)
        ? tn(items.length, '{name} placed on the board for {count} athlete · waiting to be sent to Garmin', '{name} placed on the board for {count} athletes · waiting to be sent to Garmin', { name: template.name })
        : tn(items.length, '{name} placed on the board for {count} athlete', '{name} placed on the board for {count} athletes', { name: template.name }), 'success');
    } catch (err) {
      notify(t('Could not schedule: {message}', { message: toApiError(err).message }), 'error');
      return;
    } finally {
      setSaving(false);
    }
    afterSave(andNext);
  };

  const save = async (andNext: boolean) => {
    if (!template) return;
    const targets = chosen.filter((athlete) => dateOf(athlete.athleteId) >= today);
    if (targets.length === 0) return;
    if (isCellTemplate(template)) {
      await saveBoardRuns(targets, andNext);
      return;
    }
    const byDate = new Map<string, string[]>();
    targets.forEach((athlete) => {
      const date = dateOf(athlete.athleteId);
      byDate.set(date, [...(byDate.get(date) ?? []), athlete.athleteId]);
    });
    const shape = editableShape(template.steps);
    const requests = [...byDate.entries()].map(([date, ids]) => ({
      date,
      ids,
      adjustments: ids.flatMap((id): AssignmentAthleteAdjustment[] => {
        const fields = adjustments.get(id);
        if (!fields) return [];
        const steps = applyAdjustment(template.steps, fields);
        return [{ athleteId: id, name: adjustedName(template.name, shape, fields), code: adjustedCode(template, steps), steps: toPlanSteps(steps) }];
      }),
    }));
    setSaving(true);
    const once = isOnceTemplate(template);
    const source = once ? await createOnce(template) : template;
    if (!source) {
      setSaving(false);
      return;
    }
    if (!once) onUsed(template.templateId);
    const pendingSets = requests.map((request) => request.ids
      .map((athleteId) => createPendingAssignment({ templateId: source.templateId, name: template.name, athleteId, date: request.date })));
    onAssignmentsChange((current) => [...current, ...(pendingSets.flat() as unknown as AssignedWorkout[])]);
    const results = await Promise.allSettled(requests.map((request) => assignWorkoutTemplate(source.templateId, {
      ...owner,
      scheduledDate: request.date,
      ...(request.ids.length > 1 ? { athleteIds: request.ids } : { athleteId: request.ids[0] }),
      ...(request.adjustments.length ? { adjustments: request.adjustments } : {}),
      ...(notes !== null && notes.trim() !== (template.notes ?? '').trim() ? { notes: notes.trim() } : {}),
    })));
    // The scheduled workouts keep their own copy; the one-off leaves the Library.
    if (once) void deleteWorkoutTemplate(owner.clubId, owner.coachEmail, source.templateId).catch(() => undefined);
    const createdSets = results.map((result) => (result.status === 'fulfilled' ? result.value.items ?? [] : []));
    onAssignmentsChange((current) => pendingSets.reduce(
      (list, pendings, index) => pendings.reduce((acc, item, i) => resolvePending(acc, item.assignedWorkoutId, i === 0 ? createdSets[index] : []), list),
      current,
    ));
    const created = createdSets.flat();
    setPending((current) => [...current, ...created.map((item) => ({
      assignedWorkoutId: item.assignedWorkoutId,
      athleteId: item.athleteId,
      athleteEmail: item.athleteEmail,
      date: item.scheduledDate.slice(0, 10),
      name: item.name,
      weekStart,
    }))]);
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
        ? tn(created.length, '{name} scheduled for {count} athlete · waiting to be sent to Garmin', '{name} scheduled for {count} athletes · waiting to be sent to Garmin', { name: template.name })
        : tn(created.length, '{name} is scheduled for {count} athlete', '{name} is scheduled for {count} athletes', { name: template.name }), 'success');
    }
    afterSave(andNext);
  };

  // The phone shows what waits for Garmin after "Assign" (send now, another workout, or back to the board).
  const [summaryOpen, setSummaryOpen] = useState(false);
  const afterSave = (andNext: boolean) => {
    if (phone) {
      resetForNext(true);
      if (!andNext) setSummaryOpen(true);
      return;
    }
    if (andNext || layout === 'page') resetForNext();
    else onClose();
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

  const steps: Array<{ key: Step; label: string; done: string }> = [
    { key: 1, label: phone ? t('Workout') : t('Choose a workout'), done: template?.name ?? '' },
    { key: 2, label: phone ? t('Athletes') : t('Paces and athletes'), done: tn(checked.size, '{count} athlete', '{count} athletes') },
    { key: 3, label: phone ? t('Date') : t('Day and schedule'), done: '' },
  ];
  const canOpen = (key: Step) => key === 1 || (key === 2 && Boolean(template)) || (key === 3 && Boolean(template) && checked.size > 0);

  return (
    <div
      className={cn('g-af-shell', layout === 'page' && 'is-page', phone && 'is-phone')}
      {...(layout === 'page' ? { role: 'region' } : { role: 'dialog', 'aria-modal': true })}
      aria-label={t('Schedule a workout')}
      data-testid="assign-flow"
    >
      <header className="g-af-header">
        <div className="g-af-title">
          <h1>{t('Schedule a workout')}</h1>
          {/* The phone moves the week to the date step, next to the days it changes. */}
          {phone ? null : (
            <div className="g-af-week" role="group" aria-label={t('Week')}>
              <button type="button" onClick={() => onWeekChange(shiftWeeks(weekStart, -1))} aria-label={t('Previous week')}><ChevronRight size={15} /></button>
              <span>{t('Week {range}', { range: ltr(formatWeekRange(weekStart)) })}</span>
              <button type="button" onClick={() => onWeekChange(shiftWeeks(weekStart, 1))} aria-label={t('Next week')}><ChevronLeft size={15} /></button>
            </div>
          )}
        </div>
        <ol className="g-af-stepper-bar">
          {steps.map((item, index) => {
            const state = item.key === step ? 'current' : item.key < step ? 'done' : 'next';
            return (
              <li key={item.key} className={cn('g-af-step', `is-${state}`)}>
                {index > 0 ? <ChevronLeft size={14} className="g-af-step-sep" aria-hidden="true" /> : null}
                <button type="button" disabled={!canOpen(item.key)} onClick={() => setStep(item.key)} aria-current={state === 'current' ? 'step' : undefined}>
                  <span className="g-af-step-dot">{state === 'done' ? <Check size={13} /> : item.key}</span>
                  <span className="g-af-step-text">
                    <b>{item.label}</b>
                    {state === 'done' && item.done && !phone ? <small>{item.done}</small> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {layout === 'overlay' ? <button type="button" className="g-btn g-btn-sm" onClick={onClose} data-testid="assign-flow-close"><X size={15} />{t('Close')}</button> : null}
      </header>

      <main className="g-af-body">
        {step === 1 ? (
          <FamilyBrowser
            templates={library}
            folders={folders}
            usage={usage}
            favorites={favorites}
            athletes={athletes}
            referencePace={reference}
            selection={browse}
            onSelectionChange={setBrowse}
            assignLabel={t('Continue')}
            onAssign={(choice) => void assignCell(choice)}
            onAssignOnce={assignOnce}
            onCreate={(choice) => void createFromCell(choice).then((saved) => {
              if (saved) notify(t('{name} was added to the Library', { name: saved.name }), 'success');
            })}
            onEditCell={(choice) => setBuilderCell(choice.family.form ? { choice } : null)}
            onOpenCard={(choice) => setBuilderCell({ choice })}
            phone={phone}
            onPickTemplate={pickTemplate}
            onBuildNew={() => setBuilderCell({ choice: null })}
            suggestedIds={suggested}
            busy={creating}
            actions={(
              <button type="button" className="g-lf-chip" onClick={onNewWorkout} data-testid="assign-new-workout">
                <Plus size={14} /> {t('New workout')}
              </button>
            )}
          />
        ) : null}
        {step === 2 && template ? (
          <AssignFlowReview
            template={template}
            athletes={reviewAthletes}
            groups={groups}
            checked={checked}
            onCheckedChange={setChecked}
            adjustments={adjustments}
            onAdjust={(athleteId, fields) => setAdjustments((current) => {
              const next = new Map(current);
              if (fields) next.set(athleteId, fields); else next.delete(athleteId);
              return next;
            })}
            onReplaceWorkout={() => setStep(1)}
            notes={notes ?? template.notes ?? ''}
            onNotesChange={setNotes}
            onBack={() => setStep(1)}
            onContinue={() => setStep(3)}
          />
        ) : null}
        {step === 3 && template && phone ? (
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
            onDayForAll={setDayForAll}
            overrides={overrides}
            onOverride={(athleteId, date) => setOverrides((current) => {
              const next = new Map(current);
              if (date) next.set(athleteId, date); else next.delete(athleteId);
              return next;
            })}
            saving={saving}
            onSave={(andNext) => void save(andNext)}
            onBack={() => setStep(2)}
            pending={pending}
            onCancelPending={(entry) => void cancelPending(entry)}
            sending={sending}
            onSendGarmin={() => void sendToGarmin()}
            onWeekChange={onWeekChange}
            tiles={phoneTiles}
            weekKm={phoneWeekKm}
            onOpenPending={() => setSummaryOpen(true)}
          />
        ) : step === 3 && template ? (
          <AssignFlowDate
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
            onDayForAll={(date) => setDayForAll(date)}
            overrides={overrides}
            onOverride={(athleteId, date) => setOverrides((current) => {
              const next = new Map(current);
              if (date) next.set(athleteId, date); else next.delete(athleteId);
              return next;
            })}
            saving={saving}
            onSave={(andNext) => void save(andNext)}
            onBack={() => setStep(2)}
            pending={pending}
            onCancelPending={(entry) => void cancelPending(entry)}
            sending={sending}
            onSendGarmin={() => void sendToGarmin()}
          />
        ) : null}
      </main>
      {phone ? (
        <AssignPendingSheet
          open={summaryOpen}
          onOpenChange={setSummaryOpen}
          pending={pending}
          names={new Map(athletes.map((athlete) => [athlete.athleteId, athlete.name]))}
          onCancelPending={(entry) => void cancelPending(entry)}
          sending={sending}
          onSendGarmin={() => void sendToGarmin()}
          onAnother={() => setSummaryOpen(false)}
          onBackToBoard={() => { setSummaryOpen(false); onClose(); }}
        />
      ) : null}
      {builderCell ? (
        <CellBuilderDialog
          choice={builderCell.choice}
          owner={owner}
          folders={folders}
          library={library}
          saveLabel={phone ? t('Save and continue · athletes') : t('Save and continue')}
          onSaved={builderSaved}
          onOnce={(stand) => {
            setBuilderCell(null);
            setCellWorkout(stand);
            pick(stand);
            setStep(2);
          }}
          onClose={() => setBuilderCell(null)}
        />
      ) : null}
    </div>
  );
}

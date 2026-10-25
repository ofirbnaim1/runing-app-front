import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import { applyWeekAutofill, assignWorkoutTemplate, cancelAssignment, createWorkoutTemplate, deleteWorkoutTemplate, getWorkoutTemplatesLastScheduled, sendGarminPending, updateWorkoutTemplate } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, AssignmentAthleteAdjustment, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import type { AutofillSuggestion } from './week-autofill';
import { cn } from '../ui/utils';
import { formatWeekRange } from '../planning/assignment-board';
import { shiftWeeks } from '../planning/schedule-weeks';
import { builderValueFromTemplate, emptyBuilderValue, resolveBuilderCode, resolveBuilderName, toPlanSteps, validateBuilderValue, type WorkoutBuilderValue } from '../planning/workout-builder-state';
import { WorkoutBuilderDialog } from '../planning/WorkoutBuilderDialog';
import { liveWorkoutCode } from '../planning/workout-code';
import type { CoachBoardAthlete } from './board-grid';
import { createPendingAssignment, removeAssignments, resolvePending } from './board-drop';
import { applySendResults, mergeSendResponse, shouldContinueSending, type SendRunState } from './garmin-bulk';
import { EMPTY_SELECTION, FamilyBrowser, type BrowserSelection } from '../planning/FamilyBrowser';
import type { CellChoice } from '../planning/FamilyMatrixPane';
import type { AssignFlowPreset } from '../planning/assign-athlete-link';
import { AssignFlowReview, type ReviewAthlete } from './AssignFlowReview';
import { AssignFlowDate } from './AssignFlowDate';
import {
  adjustedCode,
  adjustedName,
  applyAdjustment,
  chipTag,
  editableShape,
  lastUseByTemplate,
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
  // A family card or "Edit" on a cell: the builder, where the coach sets the reps, paces and sets (e.g. 4×800 then 4×300).
  // `origin` is the Library workout it opened with: kept as is when its structure stays the same.
  const [builder, setBuilder] = useState<{ value: WorkoutBuilderValue; requestId: string; error: string; origin: WorkoutTemplate | null } | null>(null);
  const [checked, setChecked] = useState<Set<string>>(allAthletes);
  const [adjustments, setAdjustments] = useState<Map<string, AdjustmentFields>>(new Map());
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
  const dateOf = (athleteId: string) => overrides.get(athleteId) ?? dayForAll;

  const pick = (next: WorkoutTemplate) => {
    if (next.templateId !== selectedId) setAdjustments(new Map());
    setSelectedId(next.templateId);
  };

  const resetForNext = () => {
    setSelectedId('');
    setCellWorkout(null);
    setAdjustments(new Map());
    setOverrides(new Map());
    setDayForAll(presetAthlete ? preset?.date ?? '' : '');
    setChecked(allAthletes());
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

  const openBuilderFromCell = (choice: CellChoice) => {
    if (choice.template) {
      setBuilder({ value: builderValueFromTemplate(choice.template), requestId: crypto.randomUUID(), error: '', origin: choice.template });
      return;
    }
    if (!choice.family.form) return;
    const value = { ...emptyBuilderValue(), workoutType: choice.family.form.type, steps: toPlanSteps(choice.cell.steps) };
    setBuilder({ value, requestId: crypto.randomUUID(), error: '', origin: null });
  };

  // The same structure as the Library workout it opened with goes on with that workout (its texts updated when changed);
  // another structure is a new workout, saved in its type's folder. Then straight on to the paces like "Continue".
  const saveBuilder = async () => {
    if (!builder) return;
    const invalid = validateBuilderValue(builder.value);
    if (invalid) {
      setBuilder({ ...builder, error: invalid });
      return;
    }
    const payload = {
      ...owner,
      name: resolveBuilderName(builder.value),
      code: resolveBuilderCode(builder.value),
      notes: builder.value.notes.trim(),
      description: builder.value.description.trim(),
      workoutType: builder.value.workoutType,
      steps: toPlanSteps(builder.value.steps),
    };
    const origin = builder.origin;
    const initial = origin ? builderValueFromTemplate(origin) : null;
    const same = initial && builder.value.workoutType === initial.workoutType && JSON.stringify(builder.value.steps) === JSON.stringify(initial.steps);
    setCreating(true);
    try {
      if (origin && initial && same) {
        const untouched = payload.name === resolveBuilderName(initial) && payload.code === resolveBuilderCode(initial)
          && payload.notes === initial.notes.trim() && payload.description === initial.description.trim() && builder.value.folderId === initial.folderId;
        const kept = untouched ? origin : await updateWorkoutTemplate(origin.templateId, { ...payload, folderId: builder.value.folderId || origin.folderId || '' });
        if (!untouched) setCreated((current) => [...current.filter((item) => item.templateId !== kept.templateId), kept]);
        setBuilder(null);
        pick(kept);
        setCellWorkout(null);
        setStep(2);
        return;
      }
      const saved = await createWorkoutTemplate({
        ...payload,
        clientRequestId: builder.requestId,
        folderId: builder.value.folderId || typeFolderId(folders, builder.value.workoutType),
      });
      setCreated((current) => [...current, saved]);
      setBuilder(null);
      notify(t('{name} was added to the Library', { name: saved.name }), 'success');
      pick(saved);
      setCellWorkout(null);
      setStep(2);
    } catch (err) {
      setBuilder((current) => (current ? { ...current, error: toApiError(err).message } : current));
    } finally {
      setCreating(false);
    }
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
        notes: '',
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
      notify(tn(items.length, '{name} placed on the board for {count} athlete · waiting to be sent to Garmin', '{name} placed on the board for {count} athletes · waiting to be sent to Garmin', { name: template.name }), 'success');
    } catch (err) {
      notify(t('Could not schedule: {message}', { message: toApiError(err).message }), 'error');
      return;
    } finally {
      setSaving(false);
    }
    if (andNext || layout === 'page') resetForNext();
    else onClose();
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
      notify(tn(created.length, '{name} scheduled for {count} athlete · waiting to be sent to Garmin', '{name} scheduled for {count} athletes · waiting to be sent to Garmin', { name: template.name }), 'success');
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
    { key: 1, label: t('Choose a workout'), done: template?.name ?? '' },
    { key: 2, label: t('Paces and athletes'), done: tn(checked.size, '{count} athlete', '{count} athletes') },
    { key: 3, label: t('Day and schedule'), done: '' },
  ];
  const canOpen = (key: Step) => key === 1 || (key === 2 && Boolean(template)) || (key === 3 && Boolean(template) && checked.size > 0);

  return (
    <div
      className={cn('g-af-shell', layout === 'page' && 'is-page')}
      {...(layout === 'page' ? { role: 'region' } : { role: 'dialog', 'aria-modal': true })}
      aria-label={t('Schedule a workout')}
      data-testid="assign-flow"
    >
      <header className="g-af-header">
        <div className="g-af-title">
          <h1>{t('Schedule a workout')}</h1>
          <div className="g-af-week" role="group" aria-label={t('Week')}>
            <button type="button" onClick={() => onWeekChange(shiftWeeks(weekStart, -1))} aria-label={t('Previous week')}><ChevronRight size={15} /></button>
            <span>{t('Week {range}', { range: ltr(formatWeekRange(weekStart)) })}</span>
            <button type="button" onClick={() => onWeekChange(shiftWeeks(weekStart, 1))} aria-label={t('Next week')}><ChevronLeft size={15} /></button>
          </div>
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
                    {state === 'done' && item.done ? <small>{item.done}</small> : null}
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
            onEditCell={openBuilderFromCell}
            onOpenCard={openBuilderFromCell}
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
            onBack={() => setStep(1)}
            onContinue={() => setStep(3)}
          />
        ) : null}
        {step === 3 && template ? (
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
      {builder ? (
        <WorkoutBuilderDialog
          open
          onOpenChange={(open) => { if (!open) setBuilder(null); }}
          title={builder.origin ? builder.origin.name : t('Create library workout')}
          subtitle={t('Library workouts are reusable. Editing them affects future uses only.')}
          value={builder.value}
          onChange={(value) => setBuilder((current) => (current ? { ...current, value, error: '' } : current))}
          customFolders={folders}
          showFolder
          error={builder.error}
          saving={creating}
          saveLabel={t('Save and continue')}
          onSave={() => void saveBuilder()}
          findDuplicate={(code) => library.find((template) => liveWorkoutCode(template) === code)?.name ?? null}
        />
      ) : null}
    </div>
  );
}

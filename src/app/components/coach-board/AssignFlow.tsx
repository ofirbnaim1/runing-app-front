import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, X } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import { applyWeekAutofill, assignWorkoutTemplate, cancelAssignment, sendGarminPending } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, AssignmentAthleteAdjustment, WorkoutTemplate } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import type { AutofillSuggestion } from './week-autofill';
import { cn } from '../ui/utils';
import { useIsDesktopShell } from '../shell/ShellSlots';
import { formatDayLabel } from '../planning/schedule-weeks';
import { toPlanSteps } from '../planning/workout-builder-state';
import { liveWorkoutCode } from '../planning/workout-code';
import type { CoachBoardAthlete } from './board-grid';
import { createPendingAssignment, removeAssignments, resolvePending } from './board-drop';
import { applySendResults, mergeSendResponse, shouldContinueSending, type SendRunState } from './garmin-bulk';
import type { AssignFlowPreset } from '../planning/assign-athlete-link';
import { AssignFlowReview, type ReviewAthlete } from './AssignFlowReview';
import { clearAssignDraft, draftScope, readAssignDraft, storeAssignDraft } from './assign-flow-draft';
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
  mainSets,
  weekQuality,
  type AdjustmentFields,
  type PendingEntry,
} from './assign-flow';
import { boardCellTemplate, boardRunsByAthlete, isCellTemplate } from './assign-families';

// The assign flow, the same on desktop and phone: the workout comes from the Library ("Assign" there), then check the
// athletes and their paces (✎ gives one athlete their own version), then pick the day — unless a board day's "+" already
// chose the athlete and the day, which saves straight from the athletes step. Saved workouts wait as pending (kept
// while the coach picks the next workout in the Library); they go to Garmin together from the summary or the board.
// Easy and recovery cells are board runs: they go on the board, not in the Library.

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
  onUsed: (templateId: string) => void;
  weekPlan: (athleteId: string) => WeekPlan | null | undefined;
  notify: (message: string, tone: 'success' | 'error') => void;
  onClose: () => void;
  /** The Library, for this flow's athlete, day and week: "Workout", "Change workout" and the next workout. */
  onPickWorkout: () => void;
  /** `page`: inside the app frame (no close). */
  layout?: 'overlay' | 'page';
  /** Opened from the Library (a workout: straight to step 2) or from a board day (one athlete on that day). */
  preset?: AssignFlowPreset | null;
  /** Back (or a reload) to this assign: the step and the edits the coach left come back. */
  resume?: boolean;
};

type Step = 1 | 2 | 3;

// What waits for Garmin outlives the trip to the Library for the next workout (per coach, this browser tab).
const pendingKey = (coachEmail: string) => `rc.assign.pending.${coachEmail.trim().toLowerCase()}`;
export function readStoredPending(coachEmail: string): PendingEntry[] {
  try {
    const raw = window.sessionStorage.getItem(pendingKey(coachEmail));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed as PendingEntry[] : [];
  } catch {
    return [];
  }
}
function storePending(coachEmail: string, pending: ReadonlyArray<PendingEntry>) {
  try {
    if (pending.length) window.sessionStorage.setItem(pendingKey(coachEmail), JSON.stringify(pending));
    else window.sessionStorage.removeItem(pendingKey(coachEmail));
  } catch {
    /* Blocked storage: the summary still lists this visit's workouts, and the board shows the rest. */
  }
}

const NO_EVENTS: ReadonlyArray<CalendarEvent> = [];
const NO_GHOSTS: ReadonlyMap<string, ReadonlyArray<AutofillSuggestion>> = new Map();

export function AssignFlow({
  owner, weekStart, today, onWeekChange, athletes, groups, assignments, events = NO_EVENTS, ghosts = NO_GHOSTS, onAssignmentsChange, templates,
  onUsed, weekPlan, notify, onClose, onPickWorkout, layout = 'overlay', preset = null, resume = false,
}: AssignFlowProps) {
  const presetAthlete = preset?.athleteId && athletes.some((athlete) => athlete.athleteId === preset.athleteId) ? preset.athleteId : '';
  const allAthletes = () => new Set(presetAthlete ? [presetAthlete] : athletes.map((athlete) => athlete.athleteId));
  const [presetCell] = useState(() => (preset?.cellKey && !preset.templateId ? boardCellTemplate(preset.cellKey, owner) : null));
  const scope = draftScope(preset);
  const [draft] = useState(() => (resume ? readAssignDraft(owner.coachEmail, scope) : null));
  const draftWeek = draft?.week === weekStart ? draft : null;
  const [step, setStep] = useState<Step>(draft?.step ?? 2);
  const [selectedId] = useState(preset?.templateId || presetCell?.templateId || '');
  const [cellWorkout] = useState<WorkoutTemplate | null>(presetCell);
  const phone = !useIsDesktopShell();
  // A board day's "+": the athlete and the day are chosen, so the athletes step saves (no date step).
  const direct = Boolean(presetAthlete && preset?.date);
  const [checked, setChecked] = useState<Set<string>>(() => (draft ? new Set(draft.checked) : allAthletes()));
  const [adjustments, setAdjustments] = useState<Map<string, AdjustmentFields>>(() => new Map(draft?.adjustments ?? []));
  // Step 2's notes for this assign; null = the workout's own notes, unchanged.
  const [notes, setNotes] = useState<string | null>(draft?.notes ?? null);
  const [dayForAll, setDayForAll] = useState(draftWeek?.dayForAll ?? preset?.date ?? '');
  // The roster may arrive after the flow opens: start with everyone (or the board day's athlete) once it does.
  const roster = athletes.length;
  useEffect(() => {
    if (roster > 0) setChecked((current) => (current.size === 0 ? allAthletes() : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, presetAthlete]);
  const [overrides, setOverrides] = useState<Map<string, string>>(() => new Map(draftWeek?.overrides ?? []));
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<PendingEntry[]>(() => readStoredPending(owner.coachEmail));
  useEffect(() => storePending(owner.coachEmail, pending), [owner.coachEmail, pending]);
  const [sending, setSending] = useState(false);

  const template = (cellWorkout && cellWorkout.templateId === selectedId
    ? cellWorkout
    : templates.find((item) => item.templateId === selectedId && item.status !== 'archived')) ?? null;
  // No workout, or a Library workout that is no longer there (archived, deleted): back to the Library to choose one.
  useEffect(() => {
    if (!template && (!selectedId || templates.length > 0)) onPickWorkout();
  }, [onPickWorkout, selectedId, template, templates.length]);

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

  // The date step: each chosen athlete's own version of the workout (code, km, main pace) and week km.
  const phoneTiles = useMemo(() => {
    const tiles = new Map<string, AssignTile>();
    if (!template) return tiles;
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
  }, [adjustments, chosen, template]);
  const phoneWeekKm = useMemo(() => new Map(athletes.map((athlete) => [athlete.athleteId, weekKmText(weekPlan(athlete.athleteId))])), [athletes, weekPlan]);
  const dateOf = (athleteId: string) => overrides.get(athleteId) ?? dayForAll;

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
    onUsed(template.templateId);
    const pendingSets = requests.map((request) => request.ids
      .map((athleteId) => createPendingAssignment({ templateId: template.templateId, name: template.name, athleteId, date: request.date })));
    onAssignmentsChange((current) => [...current, ...(pendingSets.flat() as unknown as AssignedWorkout[])]);
    const results = await Promise.allSettled(requests.map((request) => assignWorkoutTemplate(template.templateId, {
      ...owner,
      scheduledDate: request.date,
      ...(request.ids.length > 1 ? { athleteIds: request.ids } : { athleteId: request.ids[0] }),
      ...(request.adjustments.length ? { adjustments: request.adjustments } : {}),
      ...(notes !== null && notes.trim() !== (template.notes ?? '').trim() ? { notes: notes.trim() } : {}),
    })));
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

  // After "Assign": what waits for Garmin (send now, another workout, or back to the board); "and continue" goes
  // straight to the Library for the next one. The pending list travels with the coach either way.
  const [summary, setSummary] = useState<'peek' | 'saved' | null>(null);
  // Leaving for a tab or a link keeps this assign for Back; a save or a close ends it.
  const ended = useRef(false);
  useEffect(() => {
    if (summary === 'saved' || ended.current) return;
    storeAssignDraft(owner.coachEmail, { scope, week: weekStart, step, checked: [...checked], adjustments: [...adjustments], notes, dayForAll, overrides: [...overrides] });
  }, [owner.coachEmail, scope, weekStart, step, checked, adjustments, notes, dayForAll, overrides, summary]);
  const close = () => {
    ended.current = true;
    clearAssignDraft(owner.coachEmail);
    onClose();
  };
  const afterSave = (andNext: boolean) => {
    ended.current = true;
    clearAssignDraft(owner.coachEmail);
    if (andNext) onPickWorkout();
    else setSummary('saved');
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
    { key: 1, label: t('Workout'), done: template?.name ?? '' },
    { key: 2, label: t('Athletes'), done: tn(checked.size, '{count} athlete', '{count} athletes') },
    ...(direct ? [] : [{ key: 3 as Step, label: t('Date'), done: '' }]),
  ];
  const canOpen = (key: Step) => key === 1 || (key === 2 && Boolean(template)) || (key === 3 && Boolean(template) && checked.size > 0);
  const openStep = (key: Step) => (key === 1 ? onPickWorkout() : setStep(key));
  const presetName = athletes.find((athlete) => athlete.athleteId === presetAthlete)?.name ?? '';
  const presetDay = preset?.date ? formatDayLabel(preset.date) : '';

  return (
    <div
      className={cn('g-af-shell', layout === 'page' && 'is-page', phone ? 'is-phone' : 'is-desk')}
      {...(layout === 'page' ? { role: 'region' } : { role: 'dialog', 'aria-modal': true })}
      aria-label={t('Schedule a workout')}
      data-testid="assign-flow"
    >
      <header className="g-af-header">
        <div className="g-af-title">
          <h1>{t('Schedule a workout')}</h1>
          {/* The week sits in the date step, next to the days it changes; a board day's "+" names its day here. */}
          {direct && presetName ? <span className="g-af-for" data-testid="assign-flow-for">{t('For {name} · {day}', { name: presetName, day: presetDay })}</span> : null}
        </div>
        <ol className="g-af-stepper-bar">
          {steps.map((item, index) => {
            const state = item.key === step ? 'current' : item.key < step ? 'done' : 'next';
            return (
              <li key={item.key} className={cn('g-af-step', `is-${state}`)}>
                {index > 0 ? <ChevronLeft size={14} className="g-af-step-sep" aria-hidden="true" /> : null}
                <button type="button" disabled={!canOpen(item.key)} onClick={() => openStep(item.key)} aria-current={state === 'current' ? 'step' : undefined}>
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
        {layout === 'overlay' ? <button type="button" className="g-btn g-btn-sm" onClick={close} data-testid="assign-flow-close"><X size={15} />{t('Close')}</button> : null}
      </header>

      <main className="g-af-body">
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
            onReplaceWorkout={onPickWorkout}
            notes={notes ?? template.notes ?? ''}
            onNotesChange={setNotes}
            onContinue={() => (direct ? void save(false) : setStep(3))}
            continueLabel={direct ? t('Assign to {name} · {day}', { name: presetName, day: presetDay }) : undefined}
            busy={saving}
          />
        ) : null}
        {step === 3 && template ? (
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
            pending={pending}
            onWeekChange={onWeekChange}
            tiles={phoneTiles}
            weekKm={phoneWeekKm}
            onOpenPending={() => setSummary('peek')}
          />
        ) : null}
      </main>
      {/* A bottom sheet on the phone, a centered dialog on desktop; closing it after a save is "another workout". */}
      <AssignPendingSheet
        open={summary !== null}
        onOpenChange={(open) => { if (!open) (summary === 'saved' ? onPickWorkout() : setSummary(null)); }}
        pending={pending}
        names={new Map(athletes.map((athlete) => [athlete.athleteId, athlete.name]))}
        onCancelPending={(entry) => void cancelPending(entry)}
        sending={sending}
        onSendGarmin={() => void sendToGarmin()}
        onAnother={onPickWorkout}
        onBackToBoard={() => { setSummary(null); close(); }}
      />
    </div>
  );
}

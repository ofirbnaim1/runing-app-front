import { t, tn } from '../../i18n/i18n.ts';
import { isKeyByDefault } from './key-session.ts';
import type {
  ApplyTrainingPlanRequest,
  PlanningOwnershipInput,
  SaveTrainingPlanRequest,
  TrainingPlan,
  TrainingPlanAnchor,
  TrainingPlanApplyResponse,
  TrainingPlanItem,
  TrainingPlanLevel,
  TrainingPlanPhase,
  TrainingPlanWeek,
  WorkoutStep,
  WorkoutTemplate,
} from '../../api/planning-contracts.ts';
import { summarizeWorkoutStructure } from './builder-structure.ts';
import { formatDayLabel } from './schedule-weeks.ts';

// Training plans: the builder's draft, the week totals and the apply request. Pure (no React) so the rules
// are unit-tested. Weeks are 1-based and days are 0 = Sunday ... 6 = Saturday, like the backend.

export const PLAN_MAX_WEEKS = 24;
export const PLAN_MAX_ITEMS = 400;
export const PLAN_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export const PLAN_PHASES: ReadonlyArray<TrainingPlanPhase> = ['base', 'build', 'peak', 'taper', 'recovery', 'race'];

export function phaseLabel(phase: TrainingPlanPhase | ''): string {
  switch (phase) {
    case 'base': return t('Base');
    case 'build': return t('Build');
    case 'peak': return t('Peak');
    case 'taper': return t('Taper');
    case 'recovery': return t('Recovery week');
    case 'race': return t('Race week');
    default: return t('No phase');
  }
}

export const PLAN_LEVELS: ReadonlyArray<TrainingPlanLevel> = ['beginner', 'intermediate', 'advanced'];

export function levelLabel(level: TrainingPlanLevel | ''): string {
  switch (level) {
    case 'beginner': return t('Beginner');
    case 'intermediate': return t('Intermediate');
    case 'advanced': return t('Advanced');
    default: return t('Any level');
  }
}

export type PlanDraft = {
  planId: string | null;
  version: number | null;
  name: string;
  description: string;
  goal: string;
  /** Kilometres as typed ('' when none). */
  raceDistanceKm: string;
  level: TrainingPlanLevel | '';
  weeks: number;
  items: TrainingPlanItem[];
  weekDetails: TrainingPlanWeek[];
};

export function emptyPlanDraft(): PlanDraft {
  return {
    planId: null,
    version: null,
    name: '',
    description: '',
    goal: '',
    raceDistanceKm: '',
    level: '',
    weeks: 8,
    items: [],
    weekDetails: [],
  };
}

export function draftFromPlan(plan: TrainingPlan): PlanDraft {
  return {
    planId: plan.planId,
    version: plan.version,
    name: plan.name,
    description: plan.description ?? '',
    goal: plan.goal ?? '',
    raceDistanceKm: plan.raceDistanceMeters ? String(Math.round((plan.raceDistanceMeters / 1000) * 1000) / 1000) : '',
    level: plan.level ?? '',
    weeks: plan.weeks,
    items: plan.items.map((item) => ({ ...item })),
    weekDetails: plan.weekDetails.map((week) => ({ ...week })),
  };
}

let itemCounter = 0;
/** A client-side id for a new item; the server keeps it when it is unique, else issues its own. */
export function newItemId(): string {
  itemCounter += 1;
  return `new-${Date.now().toString(36)}-${itemCounter}`;
}

export type PlanWorkoutSource =
  | { kind: 'template'; templateId: string; workoutType?: string | null; code?: string | null }
  | { kind: 'inline'; inline: NonNullable<TrainingPlanItem['inline']> };

export function addPlanItem(draft: PlanDraft, week: number, dayOfWeek: number, source: PlanWorkoutSource): PlanDraft {
  if (week < 1 || week > draft.weeks || dayOfWeek < 0 || dayOfWeek > 6) return draft;
  if (draft.items.length >= PLAN_MAX_ITEMS) return draft;
  const item: TrainingPlanItem = {
    itemId: newItemId(),
    week,
    dayOfWeek,
    templateId: source.kind === 'template' ? source.templateId : null,
    inline: source.kind === 'inline' ? source.inline : null,
    notes: '',
    // Quality and long workouts start as key sessions; the coach can untick it in the session details.
    isKeySession: source.kind === 'template'
      ? isKeyByDefault(source.workoutType, source.code)
      : isKeyByDefault(source.inline.workoutType, source.inline.code),
  };
  return { ...draft, items: [...draft.items, item] };
}

export function removePlanItem(draft: PlanDraft, itemId: string): PlanDraft {
  return { ...draft, items: draft.items.filter((item) => item.itemId !== itemId) };
}

export function updatePlanItem(draft: PlanDraft, itemId: string, patch: Partial<Pick<TrainingPlanItem, 'notes' | 'isKeySession'>>): PlanDraft {
  return { ...draft, items: draft.items.map((item) => (item.itemId === itemId ? { ...item, ...patch } : item)) };
}

export function movePlanItem(draft: PlanDraft, itemId: string, week: number, dayOfWeek: number): PlanDraft {
  if (week < 1 || week > draft.weeks || dayOfWeek < 0 || dayOfWeek > 6) return draft;
  return { ...draft, items: draft.items.map((item) => (item.itemId === itemId ? { ...item, week, dayOfWeek } : item)) };
}

export function copyPlanItem(draft: PlanDraft, itemId: string, week: number, dayOfWeek: number): PlanDraft {
  const source = draft.items.find((item) => item.itemId === itemId);
  if (!source || week < 1 || week > draft.weeks || dayOfWeek < 0 || dayOfWeek > 6) return draft;
  if (draft.items.length >= PLAN_MAX_ITEMS) return draft;
  const copy: TrainingPlanItem = {
    ...source,
    itemId: newItemId(),
    week,
    dayOfWeek,
    inline: source.inline ? { ...source.inline, steps: source.inline.steps } : null,
  };
  return { ...draft, items: [...draft.items, copy] };
}

/** Copies every session (and the phase) of one week onto another week, replacing what was there. */
export function copyPlanWeek(draft: PlanDraft, fromWeek: number, toWeek: number): PlanDraft {
  if (fromWeek === toWeek || fromWeek < 1 || toWeek < 1 || fromWeek > draft.weeks || toWeek > draft.weeks) return draft;
  const kept = draft.items.filter((item) => item.week !== toWeek);
  const copies = draft.items
    .filter((item) => item.week === fromWeek)
    .map((item) => ({ ...item, itemId: newItemId(), week: toWeek }));
  if (kept.length + copies.length > PLAN_MAX_ITEMS) return draft;
  const source = draft.weekDetails.find((week) => week.week === fromWeek);
  const details = draft.weekDetails.filter((week) => week.week !== toWeek);
  if (source) details.push({ ...source, week: toWeek });
  return { ...draft, items: [...kept, ...copies], weekDetails: details.sort((a, b) => a.week - b.week) };
}

/** Changing the length drops sessions and labels beyond the new last week. */
export function setPlanWeeks(draft: PlanDraft, weeks: number): PlanDraft {
  const next = Math.min(PLAN_MAX_WEEKS, Math.max(1, Math.round(weeks) || 1));
  return {
    ...draft,
    weeks: next,
    items: draft.items.filter((item) => item.week <= next),
    weekDetails: draft.weekDetails.filter((week) => week.week <= next),
  };
}

export function weekDetail(draft: PlanDraft, week: number): TrainingPlanWeek {
  return draft.weekDetails.find((entry) => entry.week === week) ?? { week, phase: '', notes: '' };
}

export function setWeekDetail(draft: PlanDraft, week: number, patch: Partial<Pick<TrainingPlanWeek, 'phase' | 'notes'>>): PlanDraft {
  const next = { ...weekDetail(draft, week), ...patch };
  const others = draft.weekDetails.filter((entry) => entry.week !== week);
  if (!next.phase && !next.notes.trim()) return { ...draft, weekDetails: others };
  return { ...draft, weekDetails: [...others, next].sort((a, b) => a.week - b.week) };
}

/** A sensible periodization for a plan length: base, build, peak, taper, with a recovery week every 4th week. */
export function suggestPhases(weeks: number): TrainingPlanPhase[] {
  const phases: TrainingPlanPhase[] = [];
  if (weeks < 4) return Array.from({ length: weeks }, () => 'build' as TrainingPlanPhase);
  const taper = weeks >= 10 ? 2 : 1;
  const peak = weeks >= 8 ? 2 : 1;
  const body = weeks - taper - peak;
  const base = Math.floor(body * 0.4);
  for (let week = 1; week <= weeks; week += 1) {
    if (week > weeks - taper) phases.push('taper');
    else if (week > weeks - taper - peak) phases.push('peak');
    else if (week <= base) phases.push('base');
    else phases.push('build');
  }
  // Every 4th week of base/build is a lighter recovery week (never the peak or taper).
  if (weeks >= 8) {
    for (let week = 4; week <= weeks - taper - peak; week += 4) phases[week - 1] = 'recovery';
  }
  return phases;
}

export function applySuggestedPhases(draft: PlanDraft): PlanDraft {
  const phases = suggestPhases(draft.weeks);
  const details = phases.map((phase, index) => ({ ...weekDetail(draft, index + 1), phase }));
  const clean = details.filter((entry) => entry.phase || entry.notes.trim());
  return { ...draft, weekDetails: clean };
}

export function itemsOnDay(draft: PlanDraft, week: number, dayOfWeek: number): TrainingPlanItem[] {
  return draft.items.filter((item) => item.week === week && item.dayOfWeek === dayOfWeek);
}

export type ResolvedPlanWorkout = {
  name: string;
  code: string;
  workoutType: string;
  steps: WorkoutStep[];
  /** The library workout was deleted or archived since it was added. */
  missing: boolean;
};

export function resolvePlanItem(item: TrainingPlanItem, templatesById: ReadonlyMap<string, WorkoutTemplate>): ResolvedPlanWorkout {
  if (item.inline) {
    return {
      name: item.inline.name,
      code: item.inline.code ?? '',
      workoutType: item.inline.workoutType ?? '',
      steps: item.inline.steps ?? [],
      missing: false,
    };
  }
  const template = item.templateId ? templatesById.get(item.templateId) : undefined;
  if (!template || template.status === 'archived') {
    return { name: t('Workout no longer in the Library'), code: '', workoutType: '', steps: [], missing: true };
  }
  return { name: template.name, code: template.code ?? '', workoutType: template.workoutType ?? '', steps: template.steps, missing: false };
}

export type PlanTotals = {
  sessions: number;
  keySessions: number;
  meters: number;
  seconds: number;
  /** Some session has no distance / time estimate (open-ended steps or a missing workout). */
  partial: boolean;
  missing: number;
};

function totalsFor(items: ReadonlyArray<TrainingPlanItem>, templatesById: ReadonlyMap<string, WorkoutTemplate>): PlanTotals {
  const totals: PlanTotals = { sessions: items.length, keySessions: 0, meters: 0, seconds: 0, partial: false, missing: 0 };
  for (const item of items) {
    if (item.isKeySession) totals.keySessions += 1;
    const resolved = resolvePlanItem(item, templatesById);
    if (resolved.missing) {
      totals.missing += 1;
      totals.partial = true;
      continue;
    }
    const summary = summarizeWorkoutStructure(resolved.steps);
    totals.meters += summary.totalMeters;
    totals.seconds += summary.totalSeconds;
    if (summary.partial || summary.totalMeters <= 0) totals.partial = true;
  }
  return totals;
}

export function weekTotals(draft: Pick<PlanDraft, 'items'>, week: number, templatesById: ReadonlyMap<string, WorkoutTemplate>): PlanTotals {
  return totalsFor(draft.items.filter((item) => item.week === week), templatesById);
}

export function planTotals(plan: Pick<PlanDraft, 'items'>, templatesById: ReadonlyMap<string, WorkoutTemplate>): PlanTotals {
  return totalsFor(plan.items, templatesById);
}

/** "42 km" / "≈ 42 km" / "—" for the totals row. */
export function formatPlanKm(totals: Pick<PlanTotals, 'meters' | 'partial'>): string {
  if (totals.meters <= 0) return '—';
  const km = totals.meters / 1000;
  const text = km >= 100 ? String(Math.round(km)) : String(Math.round(km * 10) / 10);
  return totals.partial ? `≈ ${text}` : text;
}

export function formatPlanHours(totals: Pick<PlanTotals, 'seconds' | 'partial'>): string {
  if (totals.seconds <= 0) return '—';
  const minutes = Math.round(totals.seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const text = hours > 0 ? `${hours}:${String(rest).padStart(2, '0')}` : `0:${String(rest).padStart(2, '0')}`;
  return totals.partial ? `≈ ${text}` : text;
}

/** '' when the draft can be saved. */
export function validatePlanDraft(draft: PlanDraft): string {
  if (!draft.name.trim()) return t('Give the plan a name.');
  if (draft.name.trim().length > 120) return t('The plan name is too long.');
  if (draft.weeks < 1 || draft.weeks > PLAN_MAX_WEEKS) return t('A plan can be 1 to {count} weeks.', { count: PLAN_MAX_WEEKS });
  if (draft.raceDistanceKm.trim() && !(Number(draft.raceDistanceKm.replace(',', '.')) > 0)) return t('Race distance must be a positive number of km.');
  if (draft.items.length > PLAN_MAX_ITEMS) return t('A plan can hold at most {count} sessions.', { count: PLAN_MAX_ITEMS });
  return '';
}

export function toSaveRequest(draft: PlanDraft, owner: PlanningOwnershipInput): SaveTrainingPlanRequest {
  const km = Number(draft.raceDistanceKm.replace(',', '.'));
  const request: SaveTrainingPlanRequest = {
    ...owner,
    name: draft.name.trim(),
    description: draft.description.trim(),
    goal: draft.goal.trim(),
    raceDistanceMeters: draft.raceDistanceKm.trim() && km > 0 ? Math.round(km * 1000) : null,
    level: draft.level,
    weeks: draft.weeks,
    items: draft.items.map((item) => ({
      itemId: item.itemId,
      week: item.week,
      dayOfWeek: item.dayOfWeek,
      templateId: item.inline ? null : item.templateId ?? null,
      inline: item.inline ?? null,
      notes: item.notes.trim(),
      isKeySession: item.isKeySession,
    })),
    weekDetails: draft.weekDetails
      .filter((week) => week.week <= draft.weeks)
      .map((week) => ({ week: week.week, phase: week.phase, notes: week.notes.trim() })),
  };
  if (draft.planId && draft.version != null) request.expectedVersion = draft.version;
  return request;
}

/** True when the two drafts would save the same plan (used to warn before leaving the builder). */
export function isDraftDirty(current: PlanDraft, saved: PlanDraft): boolean {
  return JSON.stringify(normalizeForCompare(current)) !== JSON.stringify(normalizeForCompare(saved));
}

function normalizeForCompare(draft: PlanDraft) {
  return {
    ...draft,
    items: [...draft.items]
      .map((item) => ({ ...item, itemId: '' }))
      .sort((a, b) => a.week - b.week || a.dayOfWeek - b.dayOfWeek || String(a.templateId ?? a.inline?.name).localeCompare(String(b.templateId ?? b.inline?.name))),
  };
}

// ---- Apply ----

export type PlanApplyMode = 'athletes' | 'group';

export type PlanApplyForm = {
  mode: PlanApplyMode;
  athleteIds: string[];
  groupId: string;
  anchor: TrainingPlanAnchor;
  /** yyyy-MM-dd. */
  date: string;
  skipPast: boolean;
};

export function createPlanApplyForm(today: string, initialAthleteIds: ReadonlyArray<string> = []): PlanApplyForm {
  return { mode: 'athletes', athleteIds: [...initialAthleteIds], groupId: '', anchor: 'start', date: today, skipPast: true };
}

export function togglePlanApplyAthlete(form: PlanApplyForm, athleteId: string, checked: boolean): PlanApplyForm {
  const rest = form.athleteIds.filter((id) => id !== athleteId);
  return { ...form, athleteIds: checked ? [...rest, athleteId] : rest };
}

/** '' when the form can be previewed / applied. */
export function validatePlanApplyForm(form: PlanApplyForm): string {
  if (form.mode === 'athletes' && form.athleteIds.length === 0) return t('Choose at least one athlete.');
  if (form.mode === 'group' && !form.groupId) return t('Choose a group.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return form.anchor === 'end' ? t('Pick the race date.') : t('Pick the start day.');
  return '';
}

export function buildPlanApplyRequest(form: PlanApplyForm, owner: PlanningOwnershipInput, dryRun: boolean): ApplyTrainingPlanRequest {
  const request: ApplyTrainingPlanRequest = {
    ...owner,
    anchor: form.anchor,
    date: form.date,
    skipPast: form.skipPast,
    dryRun,
  };
  if (form.mode === 'group') request.groupId = form.groupId;
  else request.athleteIds = [...form.athleteIds];
  return request;
}

/** Same request as the preview, used to ignore a stale preview after the form changed. */
export function planApplyPreviewKey(form: PlanApplyForm): string {
  return JSON.stringify([form.mode, form.mode === 'group' ? form.groupId : [...form.athleteIds].sort(), form.anchor, form.date, form.skipPast]);
}

/** "Oct 19 – Nov 14". */
export function describePlanRange(preview: Pick<TrainingPlanApplyResponse, 'firstDate' | 'lastDate'>): string {
  if (!preview.firstDate || !preview.lastDate) return '';
  const first = formatDayLabel(preview.firstDate);
  const last = formatDayLabel(preview.lastDate);
  return first === last ? first : `${first} – ${last}`;
}

/** The preview blocks applying when it found problems, or when there is nothing new to create. */
export function isPlanPreviewBlocked(preview: TrainingPlanApplyResponse | null): boolean {
  return !preview || preview.problems.length > 0 || preview.totalAssignments === 0;
}

export function describePlanApplyDone(result: Pick<TrainingPlanApplyResponse, 'createdCount' | 'athleteCount' | 'skippedDuplicateCount'>): string {
  const base = tn(result.createdCount, 'Scheduled {count} workout', 'Scheduled {count} workouts');
  return result.skippedDuplicateCount > 0
    ? `${base} · ${t('{count} already there', { count: result.skippedDuplicateCount })}`
    : base;
}

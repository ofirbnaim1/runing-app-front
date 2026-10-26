import type { WeekAutofillApplyRun, WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts.ts';
import type { TemplateUse } from '../planning/library-families.ts';
import { catalogCell, parseCellKey, type CatalogCell, type CatalogForm } from '../planning/workout-catalog.ts';
import { catalogForm } from '../planning/workout-catalog-forms.ts';
import { nominalWorkoutKm, normalizeWorkoutType } from '../planning/workout-code.ts';
import { folderWorkoutType, type LastUse } from './assign-flow.ts';
import { addDays } from './week-autofill.ts';

// The families browser inside the assign flow: the usage the cards show, a catalog cell standing in for a saved
// workout (created on assign, or placed on the board as an easy run), and the "fits this week" row. Pure, no React.

export type ScheduledHistoryItem = {
  templateId: string;
  scheduledDate: string;
  athleteCount: number;
  useCount?: number;
  distinctAthletes?: number;
};

/** Last scheduled (the newer of the server's 90 days and the board's week) plus how often and for how many. */
export function templateUsage(history: ReadonlyArray<ScheduledHistoryItem>, local: ReadonlyMap<string, LastUse>): Map<string, TemplateUse> {
  const result = new Map<string, TemplateUse>();
  history.forEach((item) => result.set(item.templateId, {
    date: item.scheduledDate.slice(0, 10),
    athletes: item.athleteCount,
    uses: item.useCount ?? item.athleteCount,
    distinctAthletes: item.distinctAthletes ?? item.athleteCount,
  }));
  local.forEach((use, templateId) => {
    const known = result.get(templateId);
    if (!known) result.set(templateId, { ...use, uses: use.athletes, distinctAthletes: use.athletes });
    else if (use.date > known.date) result.set(templateId, { ...known, date: use.date, athletes: use.athletes });
    else if (use.date === known.date) result.set(templateId, { ...known, athletes: Math.max(use.athletes, known.athletes) });
  });
  return result;
}

/** Ids of the stand-in workouts built from a catalog cell (never sent to the server as a template id). */
export const CELL_TEMPLATE_PREFIX = 'cell:';

export const isCellTemplate = (template: Pick<WorkoutTemplate, 'templateId'> | null | undefined) =>
  Boolean(template?.templateId.startsWith(CELL_TEMPLATE_PREFIX));

/** A catalog cell as a workout the flow can show in steps 2 and 3 before it exists in the Library. */
export function cellTemplate(form: Pick<CatalogForm, 'type'>, cell: Pick<CatalogCell, 'key' | 'code' | 'steps'>, owner: { clubId: string; coachEmail: string }): WorkoutTemplate {
  return {
    templateId: `${CELL_TEMPLATE_PREFIX}${cell.key}`,
    name: cell.code,
    code: cell.code,
    notes: '',
    workoutType: form.type,
    folderId: '',
    steps: cell.steps,
    version: 0,
    status: 'active',
    clubId: owner.clubId,
    coachEmail: owner.coachEmail,
    createdByCoachEmail: owner.coachEmail,
    updatedByCoachEmail: owner.coachEmail,
    createdAt: '',
    updatedAt: '',
  } as WorkoutTemplate;
}

/** Ids of a one-off workout (the stage editor's "continue without saving"): created when assigned, then removed. */
export const ONCE_TEMPLATE_PREFIX = 'once:';

export const isOnceTemplate = (template: Pick<WorkoutTemplate, 'templateId'> | null | undefined) =>
  Boolean(template?.templateId.startsWith(ONCE_TEMPLATE_PREFIX));

export function onceTemplate(form: Pick<CatalogForm, 'type'>, cell: Pick<CatalogCell, 'key' | 'code' | 'steps'>, owner: { clubId: string; coachEmail: string }): WorkoutTemplate {
  return { ...cellTemplate(form, cell, owner), templateId: `${ONCE_TEMPLATE_PREFIX}${cell.key}` };
}

/** A workout built in the phone builder and assigned as a one-off ("חד-פעמי"): created when assigned, then removed. */
export function builderOnceTemplate(
  fields: Pick<WorkoutTemplate, 'name' | 'code' | 'notes' | 'workoutType' | 'steps'> & { description?: string },
  owner: { clubId: string; coachEmail: string },
): WorkoutTemplate {
  return {
    ...cellTemplate({ type: fields.workoutType }, { key: crypto.randomUUID(), code: fields.code, steps: fields.steps }, owner),
    templateId: `${ONCE_TEMPLATE_PREFIX}${crypto.randomUUID()}`,
    name: fields.name,
    notes: fields.notes,
    description: fields.description,
  } as WorkoutTemplate;
}

/** The catalog form and cell behind a cell key (a matrix cell dragged onto the board); null when it is not one. */
export function catalogEntry(key: string): { form: CatalogForm; cell: CatalogCell } | null {
  const parsed = parseCellKey(key);
  const form = parsed ? catalogForm(parsed.formId) : null;
  return parsed && form ? { form, cell: catalogCell(form, parsed.params) } : null;
}

/** An easy or recovery cell from its key (the Library sends one to the assign flow); null for anything else. */
export function boardCellTemplate(key: string, owner: { clubId: string; coachEmail: string }): WorkoutTemplate | null {
  const entry = catalogEntry(key);
  if (!entry?.form.boardOnly) return null;
  return cellTemplate(entry.form, entry.cell, owner);
}

/** The top-level folder of the cell's type, where a workout created from the matrix is filed ('' = unfiled). */
export function typeFolderId(folders: ReadonlyArray<WorkoutTemplateFolder>, workoutType: string): string {
  const type = normalizeWorkoutType(workoutType);
  return folders.find((folder) => folderWorkoutType(folder) === type)?.folderId ?? '';
}

/**
 * Easy and recovery runs are board runs, not Library workouts: they go on the board through the week plan, one run per
 * athlete and day, the distance of the athlete's own version (✎) when there is one.
 */
export function boardRunsByAthlete(
  template: Pick<WorkoutTemplate, 'name' | 'code' | 'steps'>,
  entries: ReadonlyArray<{ athleteId: string; date: string; steps?: ReadonlyArray<WorkoutStep>; name?: string; code?: string }>,
): Map<string, WeekAutofillApplyRun[]> {
  const result = new Map<string, WeekAutofillApplyRun[]>();
  entries.forEach((entry) => {
    const run: WeekAutofillApplyRun = {
      date: entry.date,
      distanceKm: nominalWorkoutKm(entry.steps ?? template.steps),
      kind: 'easy',
      slot: 'single',
      name: entry.name ?? template.name,
      code: entry.code ?? template.code ?? template.name,
    };
    result.set(entry.athleteId, [...(result.get(entry.athleteId) ?? []), run]);
  });
  return result;
}

/** The week's km still open for a typical athlete: the median over athletes with a target. */
export function medianRemainingKm(plans: ReadonlyArray<{ targetKm: number | null; plannedKm: number } | null | undefined>): number | null {
  const open = plans
    .filter((plan): plan is { targetKm: number; plannedKm: number } => Boolean(plan && plan.targetKm && plan.targetKm > 0))
    .map((plan) => Math.max(0, plan.targetKm - plan.plannedKm))
    .sort((a, b) => a - b);
  if (open.length === 0) return null;
  const middle = Math.floor(open.length / 2);
  return open.length % 2 ? open[middle] : (open[middle - 1] + open[middle]) / 2;
}

/**
 * "Fits this week": quality workouts whose session fits the km still open (between a third of it and all of it) and
 * that were not scheduled in the last 14 days, the closest to half of what is open first.
 */
export function fitsThisWeek(
  templates: ReadonlyArray<Pick<WorkoutTemplate, 'templateId' | 'steps' | 'workoutType'>>,
  remainingKm: number | null,
  usage: ReadonlyMap<string, Pick<TemplateUse, 'date'>>,
  today: string,
  limit = 12,
): Set<string> {
  if (remainingKm == null || remainingKm < 3) return new Set();
  const since = addDays(today, -14);
  const quality = new Set<string>(['intervals', 'repetitions', 'tempo', 'progression', 'fartlek', 'hills', 'long', 'test']);
  return new Set(templates
    .filter((template) => quality.has(normalizeWorkoutType(template.workoutType)))
    .filter((template) => (usage.get(template.templateId)?.date ?? '') < since)
    .map((template) => ({ id: template.templateId, km: nominalWorkoutKm(template.steps) }))
    .filter((item) => item.km >= remainingKm / 3 && item.km <= remainingKm)
    .sort((a, b) => Math.abs(a.km - remainingKm / 2) - Math.abs(b.km - remainingKm / 2))
    .slice(0, limit)
    .map((item) => item.id));
}

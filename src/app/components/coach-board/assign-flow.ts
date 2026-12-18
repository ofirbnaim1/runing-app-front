import type { AssignedWorkout, WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts.ts';
import type { CalendarEvent } from '../../api/range-events-contracts.ts';
import { ltr, t } from '../../i18n/i18n.ts';
import { eventsOnDate } from '../calendar-events/calendar-events.ts';
import { classifyStepIntensity, VDOT_ZONE_BY_TARGET } from '../planning/builder-structure.ts';
import { effectiveFolderId, UNFILED_FOLDER_ID, WORKOUT_TYPE_LABELS } from '../planning/library-folders.ts';
import { compactExtent, isStrideRepetition } from '../planning/structure-motif.ts';
import { measured, s as seconds } from '../planning/workout-catalog.ts';
import { cloneStepWithNewKeys } from '../planning/workout-step-utils.ts';
import { formatVdotTargetValue, MAX_VDOT_OFFSET_SECONDS, parseVdotTarget } from '../planning/vdot-targets.ts';
import { templateWorkoutType } from '../planning/workout-type-settings.ts';
import { anchorWorkoutKm, currentCodeForm, generateWorkoutCode, normalizeCodeText, WORKOUT_TYPE_VALUES, type WorkoutTypeValue } from '../planning/workout-code.ts';
import { anchorPace, splitWorkoutParts, type AthletePaceContext } from './athlete-estimate.ts';
import { isHardType } from './load-warnings.ts';
import { addDays, isAutofillOrigin, isLiveAssignment, isLongAssignment } from './week-autofill.ts';

// Assign flow (desktop): a full screen in three steps. 1 a workout from the Library (Explorer-style folders,
// then recipe cards), 2 paces and athletes (one row per athlete, an athlete's own version with ✎), 3 the day
// (one day for everyone, an athlete's chip dragged to another day). Pure helpers, no React.

// ---- Step 1: folders --------------------------------------------------------------------------------------

export type ExplorerFolder = {
  id: string;
  name: string;
  /** Workouts filed directly in it. */
  count: number;
  /** Folders inside it. */
  folders: number;
  /** `auto`: a type folder of its own for the workouts filed nowhere (no real folder of that type exists). */
  kind: 'type' | 'mine' | 'unfiled' | 'auto';
  workoutType?: WorkoutTypeValue;
};

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** The workout type a folder stands for: a top-level folder named like the type ("Intervals", "אינטרוולים"). */
export function folderWorkoutType(folder: Pick<WorkoutTemplateFolder, 'name' | 'parentFolderId'>): WorkoutTypeValue | null {
  if ((folder.parentFolderId ?? '').trim()) return null;
  const type = WORKOUT_TYPE_VALUES.find((value) => sameName(folder.name, t(WORKOUT_TYPE_LABELS[value])) || sameName(folder.name, WORKOUT_TYPE_LABELS[value]));
  return type ?? null;
}

/** The folder a folder sits in; '' at the top level (also when its parent no longer exists). */
export function parentOf(folder: Pick<WorkoutTemplateFolder, 'parentFolderId'>, ids: ReadonlySet<string>): string {
  const parent = (folder.parentFolderId ?? '').trim();
  return parent && ids.has(parent) ? parent : '';
}

/** A workout type's own folder for the workouts filed nowhere: `type:intervals`. */
export const AUTO_TYPE_FOLDER_PREFIX = 'type:';
/** Folders the coach cannot rename or delete ("No folder" and the automatic type folders). */
export const isFixedFolder = (folder: Pick<ExplorerFolder, 'kind'>) => folder.kind === 'unfiled' || folder.kind === 'auto';

type ExplorerTemplate = Pick<WorkoutTemplate, 'folderId' | 'name'> & Partial<Pick<WorkoutTemplate, 'code' | 'workoutType' | 'steps'>>;

/**
 * The folder a workout opens from in the explorer: its own folder when the server still lists it; a workout
 * filed nowhere goes to the top-level folder of its type (when the coach has one) or to that type's automatic
 * folder, so a Library that was never organised still opens by type instead of one long "No folder".
 */
export function explorerFolderOf(template: ExplorerTemplate, folders: ReadonlyArray<WorkoutTemplateFolder>, ids?: ReadonlySet<string>): string {
  const filed = effectiveFolderId(template, ids ?? new Set(folders.map((folder) => folder.folderId)));
  if (filed !== UNFILED_FOLDER_ID) return filed;
  const type = templateWorkoutType(template);
  const own = folders.find((folder) => folderWorkoutType(folder) === type);
  return own ? own.folderId : `${AUTO_TYPE_FOLDER_PREFIX}${type}`;
}

/**
 * The folders shown inside `parentId` ('' = the Library itself): at the top, "Workout types" (in the type order,
 * the automatic ones among them) and "My folders" (A–Z, then "No folder" when something is unfiled); inside a
 * folder, its own folders.
 */
export function explorerFolders(
  folders: ReadonlyArray<WorkoutTemplateFolder>,
  templates: ReadonlyArray<ExplorerTemplate>,
  parentId = '',
): { types: ExplorerFolder[]; mine: ExplorerFolder[] } {
  const ids = new Set(folders.map((folder) => folder.folderId));
  const counts = new Map<string, number>();
  templates.forEach((template) => {
    const id = explorerFolderOf(template, folders, ids);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  });
  const children = new Map<string, number>();
  folders.forEach((folder) => {
    const parent = parentOf(folder, ids);
    if (parent) children.set(parent, (children.get(parent) ?? 0) + 1);
  });
  const shown = folders.filter((folder) => parentOf(folder, ids) === parentId);
  const toItem = (folder: WorkoutTemplateFolder, kind: ExplorerFolder['kind'], workoutType?: WorkoutTypeValue): ExplorerFolder => ({
    id: folder.folderId,
    name: folder.name,
    count: counts.get(folder.folderId) ?? 0,
    folders: children.get(folder.folderId) ?? 0,
    kind,
    ...(workoutType ? { workoutType } : {}),
  });
  const types: ExplorerFolder[] = [];
  const mine: ExplorerFolder[] = [];
  shown.forEach((folder) => {
    const type = parentId ? null : folderWorkoutType(folder);
    if (type) types.push(toItem(folder, 'type', type));
    else mine.push(toItem(folder, 'mine'));
  });
  if (!parentId) {
    WORKOUT_TYPE_VALUES.forEach((type) => {
      const id = `${AUTO_TYPE_FOLDER_PREFIX}${type}`;
      const count = counts.get(id) ?? 0;
      if (count > 0) types.push({ id, name: t(WORKOUT_TYPE_LABELS[type]), count, folders: 0, kind: 'auto', workoutType: type });
    });
  }
  types.sort((a, b) => WORKOUT_TYPE_VALUES.indexOf(a.workoutType as never) - WORKOUT_TYPE_VALUES.indexOf(b.workoutType as never));
  mine.sort((a, b) => a.name.localeCompare(b.name));
  const unfiled = counts.get(UNFILED_FOLDER_ID) ?? 0;
  if (!parentId && unfiled > 0) mine.push({ id: UNFILED_FOLDER_ID, name: '', count: unfiled, folders: 0, kind: 'unfiled' });
  return { types, mine };
}

/** Library › Intervals › Short reps: the way from the top to `folderId`. */
export function folderPath(folders: ReadonlyArray<WorkoutTemplateFolder>, folderId: string): WorkoutTemplateFolder[] {
  const byId = new Map(folders.map((folder) => [folder.folderId, folder]));
  const path: WorkoutTemplateFolder[] = [];
  let current = byId.get(folderId);
  while (current && !path.includes(current)) {
    path.unshift(current);
    current = byId.get((current.parentFolderId ?? '').trim());
  }
  return path;
}

// ---- Step 1: recipe cards ------------------------------------------------------------------------------------

export type MainBlock = {
  /** null for a single block (6 km @T). */
  repeats: number | null;
  extent: string;
  /** "I", "T +5″", a coach's own text; '' when none. */
  anchor: string;
  /** "1:30", "2′"; '' without a rest. */
  rest: string;
  /** The rest or float before the next block (3′ between 3×2 km and 4×400 m); '' after the last one. */
  after: string;
};

export type RecipeCard = {
  warmup: string;
  /** The strides sets (never the main part), shown on their own row. */
  strides: MainBlock[];
  cooldown: string;
  mains: MainBlock[];
};

/** "+5s", "−10s", "±0s" for a pace offset, left to right inside Hebrew text. */
export function offsetText(offset: number): string {
  if (!offset) return ltr('±0s');
  return ltr(`${offset > 0 ? '+' : '−'}${Math.abs(Math.round(offset))}s`);
}

const kindOf = (step: WorkoutStep) => (step.stepType || '').trim().toLowerCase();
const repeatsOf = (step: WorkoutStep) => Math.max(1, Math.round(Number(step.repeatCount) || 1));
const isRest = (step: WorkoutStep) => ['rest', 'recover', 'recovery'].includes(kindOf(step));

export function anchorOf(step: WorkoutStep): string {
  const notes = (step.plannedNotes ?? '').trim();
  const vdot = parseVdotTarget(notes);
  if (!vdot) return notes && !/^(vdot_)?easy$/i.test(notes) ? notes : '';
  if (vdot.target === 'vdot_easy' && vdot.percent === 100 && !vdot.offsetSeconds) return '';
  const code = VDOT_ZONE_BY_TARGET[vdot.target].code;
  if (vdot.percent !== 100) return ltr(`${code} ${vdot.percent}%`);
  return vdot.offsetSeconds ? ltr(`${code} ${offsetText(vdot.offsetSeconds)}`) : ltr(code);
}

/** A run at the plain easy pace (no other anchor on it): the stage of a progression that reads "15′ easy". */
export function isEasyRun(step: WorkoutStep | null): boolean {
  if (!step || isRest(step)) return false;
  const notes = (step.plannedNotes ?? '').trim();
  const vdot = parseVdotTarget(notes);
  return vdot ? vdot.target === 'vdot_easy' && vdot.percent === 100 && !vdot.offsetSeconds : /^(vdot_)?easy$/i.test(notes);
}

/** Two or more single runs in a row, no reps and no rest between them: a progression's stages, not sets. */
export function isStageSequence(sets: ReadonlyArray<MainSet>): boolean {
  return sets.length > 1 && sets.every((set) => set.reps === 1 && !set.rest && !set.after);
}

function bookend(steps: ReadonlyArray<WorkoutStep>): string {
  return steps.map((step) => [compactExtent(step), anchorOf(step) ? anchorOf(step) : t('easy')].filter(Boolean).join(' ')).join(' + ');
}

/** A set whose runs are all 100 m or less: strides, never the workout's main part. */
export function isStridesRepeat(step: WorkoutStep): boolean {
  return kindOf(step) === 'repeat' && isStrideRepetition((step.children ?? []) as never);
}

/** Warm-up, strides, main part and cool-down: the strides sets are taken out of the main part. */
export function assignParts(steps: ReadonlyArray<WorkoutStep>): { warmup: WorkoutStep[]; strides: WorkoutStep[]; main: WorkoutStep[]; cooldown: WorkoutStep[] } {
  const parts = splitWorkoutParts(steps);
  return { ...parts, strides: parts.main.filter(isStridesRepeat), main: parts.main.filter((step) => !isStridesRepeat(step)) };
}

function blocksOf(list: ReadonlyArray<WorkoutStep>): MainBlock[] {
  return setsOf(list).filter((set) => set.work).map((set) => ({
    repeats: kindOf(set.step) === 'repeat' ? set.reps : null,
    extent: set.work ? compactExtent(set.work) : '',
    anchor: set.anchor,
    rest: set.rest ? compactExtent(set.rest) : '',
    after: set.after ? compactExtent(set.after) : '',
  }));
}

/** The main part as blocks: each repeat set (8 × 800 m · pace I · rest 1:30), else each running step. Strides are not main. */
export function mainBlocks(steps: ReadonlyArray<WorkoutStep>): MainBlock[] {
  return blocksOf(assignParts(steps).main);
}

/**
 * Each set of the main part (2 × 1 km, 4 × 400 m, 10′ at 3:50): its running step, rest, count and pace letter, and
 * the rest or float that follows it before the next set (a pyramid's 1′ floats, 3′ between 3×2 km and 4×400 m).
 */
export type MainSet = { step: WorkoutStep; work: WorkoutStep | null; rest: WorkoutStep | null; after: WorkoutStep | null; reps: number; anchor: string };

function setsOf(list: ReadonlyArray<WorkoutStep>): MainSet[] {
  const sets: MainSet[] = [];
  list.forEach((step) => {
    if (kindOf(step) === 'repeat') {
      const children = step.children ?? [];
      const hard = children.filter((child) => kindOf(child) === 'run' && classifyStepIntensity(child) === 'hard');
      if (hard.length > 1) {
        // A sequence (3 × (2 km M + 2 km HM + 2 km T + 3′)): one set per run, sharing the reps; the rest closes the last.
        const rest = children.find(isRest) ?? null;
        hard.forEach((work, index) => sets.push({
          step, work, rest: index === hard.length - 1 ? rest : null, after: null, reps: repeatsOf(step), anchor: anchorOf(work),
        }));
        return;
      }
      const work = children.find((child) => kindOf(child) === 'run' && classifyStepIntensity(child) === 'hard')
        ?? children.find((child) => !isRest(child)) ?? null;
      sets.push({ step, work, rest: children.find(isRest) ?? null, after: null, reps: repeatsOf(step), anchor: work ? anchorOf(work) : '' });
    } else if (isRest(step)) {
      // A rest between sets belongs to the set before it: the structure always shows it.
      const last = sets[sets.length - 1];
      if (last && !last.after) last.after = step;
    } else {
      sets.push({ step, work: step, rest: null, after: null, reps: 1, anchor: anchorOf(step) });
    }
  });
  // The jog into the cool-down is not a rest between sets.
  if (sets.length) sets[sets.length - 1].after = null;
  return sets;
}

export function mainSets(steps: ReadonlyArray<WorkoutStep>): MainSet[] {
  return setsOf(assignParts(steps).main);
}

/**
 * A set of the paces table. One run done `reps` times is `runs: [[work]]`. A round of several runs (15×(1K@M+400@T))
 * is one set with a run per place in the round; when the rounds are steps of their own whose paces change (the 400
 * gets faster each round), each place lists its step in every round, so `runs[i].length === reps`.
 */
export type PaceTableSet = MainSet & { runs: WorkoutStep[][]; round: boolean; /** How many of mainSets it covers. */ span: number };

const shapeOf = (set: MainSet, withAfter: boolean) => [
  set.work ? compactExtent(set.work as never) : '',
  set.anchor.replace(/[⁦-⁩]/g, '').trim().split(/\s/)[0],
  set.rest ? compactExtent(set.rest as never) : '',
  withAfter && set.after ? compactExtent(set.after as never) : '',
].join('|');

/** The longest run of rounds that repeats from `start`: its round length and count (count 1 when none repeats). */
function roundAt(sets: ReadonlyArray<MainSet>, start: number): { period: number; count: number } {
  let best = { period: 1, count: 1 };
  for (let period = 1; start + period * 2 <= sets.length; period += 1) {
    const head = sets.slice(start, start + period);
    if (head.some((set) => set.reps !== 1 || set.step.stepType?.toLowerCase() === 'repeat')) break;
    let count = 1;
    while (start + period * (count + 1) <= sets.length) {
      const next = sets.slice(start + period * count, start + period * (count + 1));
      const lastOfAll = start + period * (count + 1) === sets.length;
      const same = next.every((set, index) => {
        if (set.reps !== 1 || set.step.stepType?.toLowerCase() === 'repeat') return false;
        // The last run of the workout has no jog after it (it leads into the cool-down): it still closes its round.
        const withAfter = !(lastOfAll && index === period - 1);
        return shapeOf(set, withAfter) === shapeOf(head[index], withAfter);
      });
      if (!same) break;
      count += 1;
    }
    // A progression of equal stages with nothing between them stays stages; a round needs two runs or a rest.
    const counts = count > 1 && (period > 1 || head.some((set) => set.rest || set.after));
    if (counts && period * count > best.period * best.count) best = { period, count };
  }
  return best;
}

/** The main sets as the paces table shows them: a round of several runs is one set, also when its paces change. */
export function paceTableSets(steps: ReadonlyArray<WorkoutStep>): PaceTableSet[] {
  const sets = mainSets(steps);
  const out: PaceTableSet[] = [];
  let index = 0;
  while (index < sets.length) {
    const set = sets[index];
    // A repeat of several runs: setsOf gave one set per run, sharing the step.
    let end = index + 1;
    while (end < sets.length && sets[end].step === set.step && set.step.stepType?.toLowerCase() === 'repeat') end += 1;
    if (end - index > 1) {
      const group = sets.slice(index, end);
      const last = group[group.length - 1];
      out.push({ ...set, rest: last.rest, after: last.after, runs: group.map((one) => [one.work].filter((s): s is WorkoutStep => Boolean(s))), round: true, span: end - index });
      index = end;
      continue;
    }
    const { period, count } = roundAt(sets, index);
    if (count > 1) {
      const rounds = Array.from({ length: count }, (_, n) => sets.slice(index + n * period, index + (n + 1) * period));
      const head = rounds[0];
      const runs = head.map((_, place) => rounds.map((round) => round[place].work).filter((s): s is WorkoutStep => Boolean(s)));
      out.push({
        ...head[0],
        reps: count,
        // The jog after the round's last run closes the round, as a repeat's rest does.
        rest: head[period - 1].after ?? head[period - 1].rest,
        after: null,
        runs,
        round: true,
        span: period * count,
      });
      index += period * count;
      continue;
    }
    out.push({ ...set, runs: [[set.work].filter((s): s is WorkoutStep => Boolean(s))], round: false, span: 1 });
    index += 1;
  }
  return out;
}

/**
 * How many main sets are run before the Strides: 0 for Strides after the warm-up, 1 for an easy run that
 * ends with Strides. The paces table shows the Strides row at that place, in the workout's own order.
 */
export function setsBeforeStrides(steps: ReadonlyArray<WorkoutStep>): number {
  const main = splitWorkoutParts(steps).main;
  const at = main.findIndex(isStridesRepeat);
  return at <= 0 ? 0 : setsOf(main.slice(0, at).filter((step) => !isStridesRepeat(step))).length;
}

/** A fixed colour per pace letter so I, T, M and R read at a glance; a typed pace (3:50) is neutral. */
export function paceTone(anchor: string): 'e' | 'm' | 't' | 'k' | 'i' | 'r' | 'x' {
  const letter = anchor.replace(/[⁦-⁩]/g, '').trim().split(/\s/)[0].toUpperCase();
  if (letter === 'E') return 'e';
  if (letter === 'M' || letter === 'HM') return 'm';
  if (letter === 'T') return 't';
  if (/^\d+K$/.test(letter)) return 'k';
  if (letter === 'I') return 'i';
  if (letter === 'R') return 'r';
  return 'x';
}

/** The strides sets on one line: 4 × 100 m. */
export function stridesLine(blocks: ReadonlyArray<MainBlock>): string {
  return blocks.map((block) => `${block.repeats ? `${block.repeats} × ` : ''}${block.extent}`).join(' + ');
}

export function recipeCard(steps: ReadonlyArray<WorkoutStep> | null | undefined): RecipeCard {
  const parts = assignParts(steps ?? []);
  return { warmup: bookend(parts.warmup), strides: blocksOf(parts.strides), cooldown: bookend(parts.cooldown), mains: blocksOf(parts.main) };
}

/** The pace context a card's "about 58′" uses: the athlete in the middle of the club by threshold pace. */
export function referencePace(athletes: ReadonlyArray<{ pace?: AthletePaceContext }>): AthletePaceContext {
  const paced = athletes
    .map((athlete) => athlete.pace)
    .filter((pace): pace is AthletePaceContext => Boolean(pace?.anchors))
    .sort((a, b) => (a.anchors?.threshold ?? 0) - (b.anchors?.threshold ?? 0));
  return paced[Math.floor(paced.length / 2)] ?? { anchors: null };
}

export type LastUse = { date: string; athletes: number };

/** When each Library workout was last scheduled, and for how many athletes on that day. */
export function lastUseByTemplate(assignments: ReadonlyArray<Pick<AssignedWorkout, 'sourceTemplateId' | 'scheduledDate' | 'athleteId' | 'status'>>): Map<string, LastUse> {
  const days = new Map<string, Map<string, Set<string>>>();
  assignments.forEach((item) => {
    if (!item.sourceTemplateId || item.status === 'cancelled') return;
    const date = item.scheduledDate.slice(0, 10);
    const byDate = days.get(item.sourceTemplateId) ?? new Map<string, Set<string>>();
    byDate.set(date, (byDate.get(date) ?? new Set()).add(item.athleteId));
    days.set(item.sourceTemplateId, byDate);
  });
  const result = new Map<string, LastUse>();
  days.forEach((byDate, templateId) => {
    const date = [...byDate.keys()].sort().pop() as string;
    result.set(templateId, { date, athletes: byDate.get(date)?.size ?? 0 });
  });
  return result;
}

/** The club history from the server, overlaid with the board's own assignments (they include what was just scheduled). */
export function mergeLastUse(history: ReadonlyArray<{ templateId: string; scheduledDate: string; athleteCount: number }>, local: ReadonlyMap<string, LastUse>): Map<string, LastUse> {
  const result = new Map<string, LastUse>();
  history.forEach((item) => result.set(item.templateId, { date: item.scheduledDate.slice(0, 10), athletes: item.athleteCount }));
  local.forEach((use, templateId) => {
    const known = result.get(templateId);
    if (!known || use.date > known.date) result.set(templateId, use);
    else if (use.date === known.date) result.set(templateId, { date: use.date, athletes: Math.max(use.athletes, known.athletes) });
  });
  return result;
}

export type FolderSort = 'recent' | 'volume' | 'name';

/** Recent: last scheduled first, never-scheduled by last edit; volume: the main part's distance; name: A–Z. */
export function sortTemplates<T extends Pick<WorkoutTemplate, 'templateId' | 'name' | 'updatedAt'>>(
  items: readonly T[],
  sort: FolderSort,
  lastUse: ReadonlyMap<string, LastUse>,
  mainMeters: (item: T) => number,
): T[] {
  const list = [...items];
  if (sort === 'name') return list.sort((a, b) => normalizeCodeText(a.name).localeCompare(normalizeCodeText(b.name)));
  if (sort === 'volume') return list.sort((a, b) => mainMeters(b) - mainMeters(a) || a.name.localeCompare(b.name));
  const key = (item: T) => lastUse.get(item.templateId)?.date ?? '';
  return list.sort((a, b) => key(b).localeCompare(key(a)) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

// ---- Step 2: the athlete line --------------------------------------------------------------------------------

type WeekAssignment = Pick<AssignedWorkout, 'assignedWorkoutId' | 'athleteId' | 'scheduledDate' | 'status' | 'executionStatus' | 'origin' | 'workoutType' | 'code' | 'garminActivityId' | 'completedAt'>;

export type QualityCount = { done: number; planned: number };

/** The quality workouts of the week: Library workouts the coach scheduled (autofill runs left out), and how many are done. */
export function weekQuality(assignments: ReadonlyArray<WeekAssignment>, athleteId: string, weekStart: string): QualityCount {
  const end = addDays(weekStart, 6);
  const mine = assignments.filter((item) => {
    const date = item.scheduledDate.slice(0, 10);
    return item.athleteId === athleteId && date >= weekStart && date <= end && isLiveAssignment(item as never) && !isAutofillOrigin(item as never);
  });
  return { planned: mine.length, done: mine.filter((item) => Boolean(item.garminActivityId || item.completedAt)).length };
}

/** From this many quality workouts in the week the row warns (it stays checked; the coach decides). */
export const QUALITY_WARN_COUNT = 3;

/** Daniels: one session at threshold (T) pace stays within 10% of the week's volume. */
export const THRESHOLD_SHARE_LIMIT = 0.1;

/** The T km of this workout when it is more than 10% of the athlete's weekly target; null when it fits or there is no target. */
export function thresholdOverLimit(steps: ReadonlyArray<WorkoutStep>, targetKm: number | null | undefined): { km: number; limitKm: number } | null {
  if (!targetKm || targetKm <= 0) return null;
  const km = Math.round(anchorWorkoutKm(steps, 'T') * 10) / 10;
  const limitKm = Math.round(targetKm * THRESHOLD_SHARE_LIMIT * 10) / 10;
  return km > limitKm ? { km, limitKm } : null;
}

// ---- Step 2: an athlete's own version (✎) --------------------------------------------------------------------

export type EditableValue = { value: number; unit: string };

/** One main set as ✎ sees it; null for a field the set does not have. */
export type EditableSet = {
  /** null for a single run (10′ @T), which only has its own length. */
  repeats: number | null;
  /** The repeat's length, or the single run's own length. */
  rep: EditableValue | null;
  /** The set's pace target (a VDOT anchor) and its offset; null for a coach's own target. */
  pace: { target: string; offsetSeconds: number } | null;
  rest: EditableValue | null;
  /** The rest before the next set (3′ between 3×1500 and 4×400); null after the last set. */
  after: EditableValue | null;
  /** "M", "I", "T +5″": the set's pace letter, for its row. */
  anchor: string;
};

/** What ✎ can change in a workout: each main set on its own, the warm-up and the cool-down (strides stay as they are). */
export type EditableShape = {
  sets: EditableSet[];
  warmup: EditableValue | null;
  cooldown: EditableValue | null;
};

export type SetFields = { repeats: number | null; rep: number | null; paceOffset: number; rest: number | null; after: number | null };

export type AdjustmentFields = {
  sets: SetFields[];
  warmup: number | null;
  cooldown: number | null;
};

const valueOf = (step: WorkoutStep | null | undefined): EditableValue | null => (
  step && Number(step.durationValue) > 0 && step.durationUnit ? { value: Number(step.durationValue), unit: step.durationUnit } : null
);

function setPace(work: WorkoutStep | null): EditableSet['pace'] {
  const vdot = work ? parseVdotTarget(work.plannedNotes) : null;
  return vdot && vdot.percent === 100 ? { target: vdot.target, offsetSeconds: vdot.offsetSeconds } : null;
}

/** The rest step between each main set and the next one (3′ between 3×1500 and 4×400); null after the last set. */
function restsBetweenSets(steps: ReadonlyArray<WorkoutStep>): Array<WorkoutStep | null> {
  return mainSets(steps).map((set) => set.after);
}

export function editableShape(steps: ReadonlyArray<WorkoutStep>): EditableShape {
  const parts = splitWorkoutParts(steps);
  const between = restsBetweenSets(steps);
  return {
    sets: mainSets(steps).map((set, index) => ({
      repeats: kindOf(set.step) === 'repeat' ? set.reps : null,
      rep: valueOf(set.work),
      pace: setPace(set.work),
      rest: valueOf(set.rest),
      after: valueOf(between[index]),
      anchor: set.anchor,
    })),
    warmup: valueOf(parts.warmup[0]),
    cooldown: valueOf(parts.cooldown[0]),
  };
}

export function baseFields(shape: EditableShape): AdjustmentFields {
  return {
    sets: shape.sets.map((set) => ({
      repeats: set.repeats,
      rep: set.rep?.value ?? null,
      paceOffset: set.pace?.offsetSeconds ?? 0,
      rest: set.rest?.value ?? null,
      after: set.after?.value ?? null,
    })),
    warmup: shape.warmup?.value ?? null,
    cooldown: shape.cooldown?.value ?? null,
  };
}

/** The ± step of a value in its unit: 100 m, 0.5 km, 15 s, 1 min. */
export function stepSize(unit: string): number {
  switch (unit) {
    case 'meters': return 100;
    case 'km': return 0.5;
    case 'seconds': return 15;
    case 'minutes': return 1;
    default: return 1;
  }
}

const sameSet = (a: SetFields, b: SetFields) => a.repeats === b.repeats && a.rep === b.rep && a.paceOffset === b.paceOffset && a.rest === b.rest && a.after === b.after;

export function isSameFields(a: AdjustmentFields, b: AdjustmentFields): boolean {
  return a.warmup === b.warmup && a.cooldown === b.cooldown && a.sets.length === b.sets.length && a.sets.every((set, index) => sameSet(set, b.sets[index]));
}

/** A field of ✎: the warm-up, the cool-down, or a field of set n ("0.repeats"). */
export type FieldKey = 'warmup' | 'cooldown' | `${number}.${keyof SetFields}`;

/** Why a field is invalid (missing when it is fine). */
export function fieldErrors(fields: AdjustmentFields): Partial<Record<FieldKey, string>> {
  const errors: Partial<Record<FieldKey, string>> = {};
  const positive = (key: FieldKey, value: number | null) => {
    if (value != null && !(Number.isFinite(value) && value > 0)) errors[key] = t('A positive value');
  };
  fields.sets.forEach((set, index) => {
    if (set.repeats != null && (!Number.isInteger(set.repeats) || set.repeats < 1 || set.repeats > 50)) errors[`${index}.repeats`] = t('1 to 50 repeats');
    positive(`${index}.rep`, set.rep);
    positive(`${index}.rest`, set.rest);
    positive(`${index}.after`, set.after);
    if (Math.abs(set.paceOffset) > MAX_VDOT_OFFSET_SECONDS) errors[`${index}.paceOffset`] = t('Up to {seconds}s from the pace', { seconds: MAX_VDOT_OFFSET_SECONDS });
  });
  positive('warmup', fields.warmup);
  positive('cooldown', fields.cooldown);
  return errors;
}

/**
 * The typed pace: "+5" / "-10" / "+5s" is an offset in seconds; "3:33" is a pace, turned into the offset from the
 * athlete's anchor. null when it cannot be read (or a pace without the athlete's anchor).
 */
export function parsePaceInput(text: string, anchorSeconds: number | null): number | null {
  const value = text.trim().replace(/[″"״s]/gi, '').replace(/\s+/g, '');
  if (/^[+-]?\d{1,2}$/.test(value)) return Number(value);
  const clock = value.match(/^(\d{1,2}):([0-5]\d)$/);
  if (clock && anchorSeconds != null && anchorSeconds > 0) return Number(clock[1]) * 60 + Number(clock[2]) - Math.round(anchorSeconds);
  return null;
}

/** "+5s (3:33)": the offset and the athlete's pace with it. */
export function formatPaceField(offset: number, anchorSeconds: number | null): string {
  if (anchorSeconds == null || anchorSeconds <= 0) return offsetText(offset);
  const pace = Math.round(anchorSeconds + offset);
  return ltr(`${offset ? `${offset > 0 ? '+' : '−'}${Math.abs(offset)}s` : '±0s'} (${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')})`);
}

/** The athlete's own pace (s/km) of a set's anchor, before any offset. */
export function athleteAnchor(set: EditableSet, pace: AthletePaceContext | undefined): number | null {
  if (!set.pace || !pace?.anchors) return null;
  return anchorPace(pace.anchors, set.pace.target as never);
}

const withValue = (step: WorkoutStep, value: number | null): WorkoutStep => (value == null ? step : { ...step, durationValue: value });

/** The rest a new set starts after: the rest between the sets the workout has, else the set's own rest, else 3′. */
function newSetRest(steps: ReadonlyArray<WorkoutStep>): WorkoutStep {
  const between = restsBetweenSets(steps).find(Boolean);
  const sets = mainSets(steps);
  const own = sets[sets.length - 1]?.rest;
  const source = between ?? own;
  return source ? { ...cloneStepWithNewKeys(source), stepType: between ? source.stepType : 'recover' } : measured('recover', seconds(180), '');
}

/** ✎ "Add a set": the workout with copies of its last main set until it has count sets, each after a rest. */
export function withSets(steps: ReadonlyArray<WorkoutStep>, count: number): WorkoutStep[] {
  let list = [...steps];
  for (let sets = mainSets(list); sets.length > 0 && sets.length < count; sets = mainSets(list)) {
    const last = sets[sets.length - 1].step;
    const at = list.indexOf(last);
    if (at < 0) break;
    list = [...list.slice(0, at + 1), newSetRest(list), cloneStepWithNewKeys(last), ...list.slice(at + 1)];
  }
  return list;
}

/** The workout with the athlete's changes, each set on its own; the Library workout is left as it is. */
export function applyAdjustment(source: ReadonlyArray<WorkoutStep>, fields: AdjustmentFields): WorkoutStep[] {
  const steps = fields.sets.length > mainSets(source).length ? withSets(source, fields.sets.length) : source;
  const shape = editableShape(steps);
  const sets = mainSets(steps);
  const parts = splitWorkoutParts(steps);
  const firstWarmup = parts.warmup[0];
  const firstCooldown = parts.cooldown[0];
  const between = restsBetweenSets(steps);
  const repace = (step: WorkoutStep, set: EditableSet, change: SetFields): WorkoutStep => {
    if (!set.pace || change.paceOffset === set.pace.offsetSeconds) return step;
    const vdot = parseVdotTarget(step.plannedNotes);
    if (!vdot || vdot.target !== set.pace.target || vdot.percent !== 100) return step;
    return { ...step, plannedNotes: formatVdotTargetValue(vdot.target, change.paceOffset) };
  };
  const mapStep = (step: WorkoutStep): WorkoutStep => {
    if (step === firstWarmup) return withValue(step, fields.warmup);
    if (step === firstCooldown) return withValue(step, fields.cooldown);
    const gap = between.indexOf(step);
    if (gap >= 0) return withValue(step, fields.sets[gap]?.after ?? null);
    const index = sets.findIndex((set) => set.step === step);
    const change = fields.sets[index];
    if (index < 0 || !change) return step;
    const { work, rest } = sets[index];
    const set = shape.sets[index];
    if (kindOf(step) !== 'repeat') return repace(withValue(step, change.rep), set, change);
    return {
      ...step,
      repeatCount: change.repeats ?? step.repeatCount,
      children: (step.children ?? []).map((child) => {
        if (child === work) return repace(withValue(child, change.rep), set, change);
        if (child === rest) return withValue(child, change.rest);
        return repace(child, set, change);
      }),
    };
  };
  return steps.map(mapStep);
}

const extentOf = (value: EditableValue, durationValue: number | null) => compactExtent({ durationValue, durationUnit: value.unit, advancementType: 'automatic' } as never);

/** "6×800 · +5″" (one set) or "set 2: 3×400 m · +5″" (several): what differs from the Library workout, for the "Adjusted" badge. */
export function describeAdjustment(shape: EditableShape, fields: AdjustmentFields): string {
  const base = baseFields(shape);
  const parts: string[] = [];
  const last = shape.sets[shape.sets.length - 1];
  const addedText = (now: SetFields) => ltr(`${now.repeats ?? ''}×${last?.rep ? extentOf(last.rep, now.rep) : ''}`.replace(/^×/, ''));
  shape.sets.forEach((set, index) => {
    const now = fields.sets[index];
    const was = base.sets[index];
    if (!now || sameSet(now, was)) return;
    const changes: string[] = [];
    if (now.repeats !== was.repeats || now.rep !== was.rep) {
      const rep = set.rep ? extentOf(set.rep, now.rep) : '';
      changes.push(ltr(`${now.repeats ?? ''}×${rep}`.replace(/^×/, '')));
    }
    if (now.paceOffset !== was.paceOffset) changes.push(offsetText(now.paceOffset));
    if (now.rest !== was.rest && set.rest) changes.push(t('rest {value}', { value: extentOf(set.rest, now.rest) }));
    const change = changes.join(' · ');
    if (change) parts.push(shape.sets.length > 1 ? t('set {n}: {change}', { n: index + 1, change }) : change);
    if (now.after !== was.after && set.after) parts.push(t('rest after set {n}: {value}', { n: index + 1, value: extentOf(set.after, now.after) }));
  });
  fields.sets.slice(shape.sets.length).forEach((now, offset) => parts.push(t('+ set {n}: {change}', { n: shape.sets.length + offset + 1, change: addedText(now) })));
  if (fields.warmup !== base.warmup && shape.warmup) parts.push(t('warm-up {value}', { value: extentOf(shape.warmup, fields.warmup) }));
  if (fields.cooldown !== base.cooldown && shape.cooldown) parts.push(t('cool-down {value}', { value: extentOf(shape.cooldown, fields.cooldown) }));
  return parts.join(' · ');
}

/** The athlete's copy keeps the Library name with the new repeat counts ("Intervals 8×800" → "Intervals 6×800"). */
export function adjustedName(name: string, shape: EditableShape, fields: AdjustmentFields): string {
  return shape.sets.reduce((current, set, index) => {
    const repeats = fields.sets[index]?.repeats;
    const rep = fields.sets[index]?.rep;
    let next = current;
    if (set.repeats != null && repeats != null && repeats !== set.repeats) {
      const pattern = new RegExp(`(^|[^\\d])${set.repeats}(\\s*[×x*])`);
      if (pattern.test(next)) next = next.replace(pattern, `$1${repeats}$2`);
    }
    if (set.rep && rep != null && rep !== set.rep.value) next = renameExtent(next, set.rep.unit, set.rep.value, rep);
    return next;
  }, name) + fields.sets.slice(shape.sets.length).map((set) => {
    const last = shape.sets[shape.sets.length - 1];
    return ` + ${set.repeats != null ? `${set.repeats}×` : ''}${last?.rep ? extentOf(last.rep, set.rep) : ''}`;
  }).join('');
}

const KM_WORDS = '(?:ק"מ|ק״מ|קמ|km|k)';
const METER_WORDS = `(?:מ'|מ׳|מטר|m(?![a-z])|${KM_WORDS})`;
const MINUTE_WORDS = "(?:′|'|’|דק|min|m(?![a-z]))";
const numberPattern = (value: number) => String(value).replace('.', '\\.');

/** Replaces the rep's old extent in the name ("ריצה קלה 10 ק"מ" → 13, "5×1.5K" → 1.6K); the name stays as is when the extent isn't in it. */
function renameExtent(name: string, unit: string, from: number, to: number): string {
  const swap = (fromText: number, toText: number, words: string) => {
    const pattern = new RegExp(`(^|[^\\d.])${numberPattern(fromText)}(?![\\d.])(\\s*${words})`, 'i');
    return pattern.test(name) ? name.replace(pattern, `$1${toText}$2`) : null;
  };
  switch (unit) {
    case 'km': return swap(from, to, KM_WORDS) ?? name;
    case 'meters': {
      const asMeters = swap(from, to, METER_WORDS);
      if (asMeters) return asMeters;
      const afterTimes = new RegExp(`([×x*]\\s*)${from}(?![\\d.])`);
      if (afterTimes.test(name)) return name.replace(afterTimes, `$1${to}`);
      return swap(from / 1000, Math.round(to / 100) / 10, KM_WORDS) ?? name;
    }
    case 'minutes': return swap(from, to, MINUTE_WORDS) ?? name;
    default: return name;
  }
}

export function adjustedCode(template: Pick<WorkoutTemplate, 'workoutType' | 'name'>, steps: ReadonlyArray<WorkoutStep>): string {
  return generateWorkoutCode(template.workoutType, steps, template.name);
}

// ---- Step 3: the day ---------------------------------------------------------------------------------------

export type DayCheck = { tone: 'ok' | 'warn' | 'none'; label: string };

type DayAssignment = Pick<AssignedWorkout, 'assignedWorkoutId' | 'scheduledDate' | 'status' | 'executionStatus' | 'origin' | 'workoutType' | 'code' | 'name'>;

type DayEvent = Pick<CalendarEvent, 'date' | 'endDate' | 'type' | 'title'>;

/**
 * What the board already holds around the day, worst first: a race or an away day on it, another workout on it,
 * then (for quality) a race or a quality/LONG day right next to it. None without a day.
 */
export function dayCheck(
  date: string,
  workoutType: string | null | undefined,
  assignments: ReadonlyArray<DayAssignment>,
  dayLabel: (date: string) => string,
  events: ReadonlyArray<DayEvent> = [],
): DayCheck {
  if (!date) return { tone: 'none', label: '' };
  const raceOn = (day: string) => eventsOnDate(events, day).find((event) => event.type === 'race');
  const race = raceOn(date);
  if (race) return { tone: 'warn', label: t('Race day: {title}', { title: race.title }) };
  if (eventsOnDate(events, date).some((event) => event.type === 'unavailable')) return { tone: 'warn', label: t('Not available on this day') };
  const live = assignments.filter((item) => isLiveAssignment(item as never));
  const sameDay = live.find((item) => item.scheduledDate.slice(0, 10) === date);
  if (sameDay) return { tone: 'warn', label: t('Already has {tag} on this day', { tag: ltr(chipTag(sameDay)) }) };
  if (!isHardType(workoutType)) return { tone: 'ok', label: t('No quality next to it') };
  const raceAfter = raceOn(addDays(date, 1));
  if (raceAfter) return { tone: 'warn', label: t('A day before the race ({day})', { day: dayLabel(addDays(date, 1)) }) };
  const raceBefore = raceOn(addDays(date, -1));
  if (raceBefore) return { tone: 'warn', label: t('A day after the race ({day})', { day: dayLabel(addDays(date, -1)) }) };
  const hardOn = (day: string) => live.find((item) => item.scheduledDate.slice(0, 10) === day
    && !isAutofillOrigin(item as never)
    && (isLongAssignment(item as never) || isHardType(item.workoutType)));
  const before = hardOn(addDays(date, -1));
  const after = hardOn(addDays(date, 1));
  const describe = (item: DayAssignment, day: string, kind: 'before' | 'after') => {
    const tag = isLongAssignment(item as never) ? 'LONG' : (item.code ?? '').split('·')[0].trim() || t('quality');
    return kind === 'after'
      ? t('A day before {tag} ({day})', { tag: ltr(tag), day: dayLabel(day) })
      : t('A day after {tag} ({day})', { tag: ltr(tag), day: dayLabel(day) });
  };
  if (after) return { tone: 'warn', label: describe(after, addDays(date, 1), 'after') };
  if (before) return { tone: 'warn', label: describe(before, addDays(date, -1), 'before') };
  return { tone: 'ok', label: t('No quality next to it') };
}

/**
 * A code block without its paces and the rest closing a bracket: "3×(2K@T/2m)" → "3×2K", "16×(400@5K+90s)" → "16×400".
 * The brackets stay whole (cutting at the first "@" left "3×(2K").
 */
function blockTag(block: string): string {
  return block
    // A progression range keeps its distance and length only: 12K[5]@T+15s→T-5s → 12K[5].
    .replace(/@[^@]*→.*$/, '')
    .replace(/@[^/+)\s]*/g, '')
    .replace(/[/+]\d+(?:\.\d+)?[ms]\)/g, ')')
    .replace(/\(([^()+/]*)\)/g, '$1');
}

/** The short tag a board chip shows in the week grid: the code's head and block ("TMPO 3x3K"), else the name. */
export function chipTag(item: Pick<AssignedWorkout, 'code' | 'name'>): string {
  const parts = currentCodeForm(item.code).split('·').map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]} ${blockTag(parts[1])}`;
  if (parts.length === 1) return parts[0];
  return item.name;
}

// ---- What a "שיבוץ" placed ---------------------------------------------------------------------------------

/** `replaced`: החלפת אימון changed a workout already on the board, so it is sent but never cancelled from here. */
export type PendingEntry = { assignedWorkoutId: string; athleteId: string; athleteEmail: string; date: string; name: string; weekStart: string; replaced?: boolean };


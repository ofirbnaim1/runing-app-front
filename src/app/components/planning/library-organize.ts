import type { WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts.ts';
import { REPETITION_PACE_ANCHORS, generateWorkoutCode, normalizeCodeText, paceAnchorOf, type WorkoutTypeValue } from './workout-code.ts';
import { templateWorkoutType } from './workout-type-settings.ts';
import { structuralWorkoutType } from './library-structure-type.ts';

// "Organize the Library": every workout gets the current code (TYPE·main block@pace·total) as its name and is
// filed in the folder of its type. Workouts with a special name (MICHIGAN, MONA) keep their name and code.
// Pure, no React: the sheet previews the plan and the screen applies it.

export type OrganizeRow = {
  template: WorkoutTemplate;
  type: WorkoutTypeValue;
  code: string;
  name: string;
  /** The type folder's name; '' leaves the workout where it is ("other"). */
  folderName: string;
  /** The id of an existing folder with that name; '' when it still has to be created. */
  folderId: string;
  /** A session known by its own name: the name and code stay, only the type and folder move. */
  named: boolean;
  changes: { type: boolean; code: boolean; name: boolean; folder: boolean };
};

export type OrganizeGroup = { folderName: string; folderId: string; rows: OrganizeRow[] };

const REST_TYPES = new Set(['warmup', 'cooldown', 'recover', 'rest']);

function workSteps(steps: ReadonlyArray<WorkoutStep>): WorkoutStep[] {
  return steps.flatMap((step) => (step.stepType === 'repeat' ? workSteps(step.children ?? []) : REST_TYPES.has(step.stepType) ? [] : [step]));
}

/** Interval sessions run at repetition pace (1500 / 3K) are Repetitions. */
function isRepetitionSession(template: WorkoutTemplate): boolean {
  if (/@R\b/.test(template.code ?? '')) return true;
  const work = workSteps(template.steps ?? []);
  return work.length > 0 && work.every((step) => {
    const anchor = paceAnchorOf(step.plannedNotes);
    return anchor !== null && REPETITION_PACE_ANCHORS.has(anchor);
  });
}

/** A workout saved as marathon or half-marathon pace (types folded into the @M / @HM anchor). */
function isFormerRacePaceType(template: WorkoutTemplate): boolean {
  const head = (template.code ?? '').split('·')[0].trim().toUpperCase();
  return template.workoutType === 'marathon_pace' || template.workoutType === 'half_marathon' || head === 'MPCE' || head === 'HALF';
}

const LONG_EASY_METERS = 5000;
const LONG_EASY_SECONDS = 25 * 60;
const LONG_TOTAL_METERS = 24000;

function leafMeters(step: WorkoutStep): number {
  const value = Number(step.durationValue) || 0;
  if (step.durationKind !== 'distance') return 0;
  return step.durationUnit === 'km' ? value * 1000 : step.durationUnit === 'meters' ? value : 0;
}

function leafSeconds(step: WorkoutStep): number {
  const value = Number(step.durationValue) || 0;
  if (step.durationKind !== 'time') return 0;
  return step.durationUnit === 'minutes' ? value * 60 : step.durationUnit === 'seconds' ? value : 0;
}

function totalMeters(steps: ReadonlyArray<WorkoutStep>): number {
  return steps.reduce((sum, step) => sum + (step.stepType === 'repeat' ? (Number(step.repeatCount) || 1) * totalMeters(step.children ?? []) : leafMeters(step)), 0);
}

// Marathon / half-marathon pace work is a long run when the race pace finishes a long easy run (LONG·18K›6K@M)
// or the session is long-run long (LONG·3×(5K@M+1K)·28K); otherwise it is tempo at that pace (TMPO·16K@M).
function isLongRacePaceRun(template: WorkoutTemplate): boolean {
  const steps = template.steps ?? [];
  if (totalMeters(steps) >= LONG_TOTAL_METERS) return true;
  return steps.some((step) => {
    if (step.stepType === 'repeat' || REST_TYPES.has(step.stepType)) return false;
    const anchor = paceAnchorOf(step.plannedNotes);
    return (anchor === null || anchor === 'E') && (leafMeters(step) >= LONG_EASY_METERS || leafSeconds(step) >= LONG_EASY_SECONDS);
  });
}

/**
 * The type a workout belongs to now: the code prefix first, threshold read as tempo, R-paced intervals as Repetitions,
 * marathon / half-marathon pace work as a long run or tempo (its race pace stays in the @M / @HM anchor).
 */
export function organizedType(template: WorkoutTemplate): WorkoutTypeValue {
  const type = templateWorkoutType(template);
  if (isFormerRacePaceType(template)) return isLongRacePaceRun(template) ? 'long' : 'tempo';
  const read = type === 'intervals' && isRepetitionSession(template) ? 'repetitions' : type;
  // Then the main block decides between the quality types (owner 2026-12-13): a fartlek with a jog is intervals.
  return structuralWorkoutType(read, template.steps, template.code);
}

/** A code whose main block is a word (INTV·MICHIGAN, FRTK·MONA, STRD·DRILLS+6×100) names a known session. */
export function isNamedSession(code: string | null | undefined): boolean {
  const main = (code ?? '').split('·')[1] ?? '';
  // A pace after @ (FEEL, MAX) is not a session's name.
  return /[A-Z]{4,}/.test(main.replace(/strides/gi, '').replace(/@[A-Z0-9]+/g, ''));
}

function sameText(a: string | null | undefined, b: string | null | undefined) {
  return normalizeCodeText(a).replace(/\s+/g, '') === normalizeCodeText(b).replace(/\s+/g, '');
}

/** What organizing would change, per workout; workouts already in order are left out. */
export function planLibraryOrganize(
  templates: ReadonlyArray<WorkoutTemplate>,
  folders: ReadonlyArray<WorkoutTemplateFolder>,
  folderNameOf: (type: WorkoutTypeValue) => string,
): OrganizeRow[] {
  const folderByName = new Map(folders.map((folder) => [folder.name.trim().toLowerCase(), folder.folderId]));
  const rows: OrganizeRow[] = [];
  for (const template of templates) {
    const type = organizedType(template);
    const named = isNamedSession(template.code);
    const code = named ? (template.code ?? '') : generateWorkoutCode(type, template.steps, template.name);
    const name = named ? template.name : code;
    const folderName = type === 'other' ? '' : folderNameOf(type);
    const folderId = folderName ? (folderByName.get(folderName.trim().toLowerCase()) ?? '') : (template.folderId ?? '');
    const changes = {
      type: (template.workoutType ?? '') !== type,
      code: !sameText(template.code, code),
      name: !sameText(template.name, name),
      folder: folderName !== '' && (folderId === '' || folderId !== (template.folderId ?? '')),
    };
    if (changes.type || changes.code || changes.name || changes.folder) {
      rows.push({ template, type, code, name, folderName, folderId, named, changes });
    }
  }
  return rows;
}

/** Rows grouped by their target folder, in the order folders first appear; workouts that stay put come last. */
export function groupOrganizeRows(rows: ReadonlyArray<OrganizeRow>): OrganizeGroup[] {
  const groups = new Map<string, OrganizeGroup>();
  for (const row of rows) {
    const key = row.folderName || '';
    const group = groups.get(key) ?? { folderName: row.folderName, folderId: row.folderName ? row.folderId : '', rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => (a.folderName ? 0 : 1) - (b.folderName ? 0 : 1));
}

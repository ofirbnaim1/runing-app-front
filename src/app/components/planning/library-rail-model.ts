// The library as a type rail: each type lists its sub-groups, and each group shows the saved workouts filed there
// (by their main block, see classifyWorkout) and then the catalog shapes to build from. Old-structure workouts
// (the archive folder) are listed apart, to rebuild. Pure, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { libraryItemType, type SearchableTemplate } from '../coach-board/library-search.ts';
import { archiveFolderIds, isArchivedTemplate, type LibraryTemplate } from './library-families.ts';
import { WORKOUT_TYPE_LABELS } from './library-folders.ts';
import { classifyWorkout, MIXED_GROUP, TYPE_GROUPS, type WorkoutClass } from './library-groups.ts';
import { catalogCell, formTitle, tokenText, type CatalogCell, type CatalogForm } from './workout-catalog.ts';
import { formsOfType } from './workout-catalog-forms.ts';
import { structuralWorkoutType } from './library-structure-type.ts';
import { generateWorkoutCode, liveWorkoutCode, type OfferedWorkoutType } from './workout-code.ts';

/** The rail's order: quality first, then the easy days. */
export const RAIL_TYPES: ReadonlyArray<OfferedWorkoutType> = [
  'intervals', 'tempo', 'progression', 'repetitions', 'fartlek', 'hills', 'long', 'easy', 'recovery', 'strides', 'runwalk', 'test', 'race',
];

export type RailTemplate = LibraryTemplate & SearchableTemplate;

export type SavedRow<T extends RailTemplate = RailTemplate> = { kind: 'saved'; key: string; template: T; cls: WorkoutClass; code: string };
export type BaseRow = { kind: 'base'; key: string; form: CatalogForm; cell: CatalogCell; cls: WorkoutClass; title: string };
export type RailRow<T extends RailTemplate = RailTemplate> = SavedRow<T> | BaseRow;

export type RailGroup<T extends RailTemplate = RailTemplate> = { id: string; label: string; saved: SavedRow<T>[]; bases: BaseRow[] };
export type RailType<T extends RailTemplate = RailTemplate> = {
  type: OfferedWorkoutType;
  label: string;
  groups: RailGroup<T>[];
  /** Saved workouts in this type. */
  savedCount: number;
  /** Every workout the type shows: saved ones and the catalog shapes not saved yet (the rail's count, owner 2026-11-02). */
  totalCount: number;
  /** Old-structure workouts of this type, not filed automatically: rebuilt by hand. */
  old: T[];
};

const typeOf = (template: SearchableTemplate) => libraryItemType(template);

/** "אינטרוולים › 1000 מ'": where a workout of this class is filed. */
export function filedPlace(cls: Pick<WorkoutClass, 'type' | 'group'>): string {
  const group = TYPE_GROUPS[cls.type]?.find((one) => one.id === cls.group);
  const type = t(WORKOUT_TYPE_LABELS[cls.type]);
  return group ? `${type} › ${t(group.label)}` : type;
}

/** The rep length as a number: distances (`d400`) before times (`t90`), shorter first; no single rep last. */
const repOrder = (rep: string) => (rep ? (rep.startsWith('d') ? 0 : 1) * 1e7 + Number(rep.slice(1)) : 2e7);

type OrderClass = Pick<WorkoutClass, 'reps' | 'rep'> & Partial<Pick<WorkoutClass, 'type' | 'mainKm'>>;

/**
 * Progressions among themselves (owner 2026-11-02): the shorter main part first, whatever the warm-up adds to the
 * total; how many steps or repeats they have does not count. 0 for any other pair.
 */
function compareProgression(a: OrderClass, b: OrderClass): number {
  if (a.type !== 'progression' || b.type !== 'progression') return 0;
  return (a.mainKm ?? 0) - (b.mainKm ?? 0);
}

/** Library order: fewest repetitions first, then the shorter rep, then the shorter main part (a progression: main part only). */
export function compareByReps(a: OrderClass & { mainKm: number }, b: OrderClass & { mainKm: number }): number {
  return compareProgression(a, b) || a.reps - b.reps || repOrder(a.rep) - repOrder(b.rep) || a.mainKm - b.mainKm;
}

/** A recovery in seconds for ordering: a jog distance (`d200`) at about 6:00/km, a time (`t90`, `w60`, `s60`) as it is. */
const LEVEL_RANK = { beginner: 0, intermediate: 1, advanced: 2 } as const;

/** A beginners-ladder form's place: by step, then regular, pyramid, long (`lad-4`, `lad-p4`, `lad-l8`); the after-ladder blocks last. */
const ladderRank = (id: string) => {
  const match = /^lad-([pl]?)(\d+)$/.exec(id);
  return match ? Number(match[2]) * 10 + ['', 'p', 'l'].indexOf(match[1]) : 1000;
};

export type RowLevel = keyof typeof LEVEL_RANK | null | undefined;

/**
 * A group's saved workouts and catalog shapes as one list, easiest on top: level (beginner first, none last), then
 * fewer repetitions, the shorter rep and the shorter workout (total estimated distance). Progressions go by their main
 * part's distance alone after the level, then the total.
 */
export function orderGroupRows<R extends { cls: OrderClass }>(
  rows: ReadonlyArray<R>,
  levelOf: (row: R) => RowLevel,
  kmOf: (row: R) => number,
): R[] {
  const rank = (row: R) => { const level = levelOf(row); return level ? LEVEL_RANK[level] : 3; };
  return [...rows].sort((a, b) => rank(a) - rank(b) || compareProgression(a.cls, b.cls) || a.cls.reps - b.cls.reps || repOrder(a.cls.rep) - repOrder(b.cls.rep)
    || kmOf(a) - kmOf(b));
}

/**
 * How many rows of each level the given groups hold; rows with no level are not counted. Pass the groups as they are
 * shown (after the search and the group or rep chip), so a level chip's number matches what tapping it lists.
 */
export function countLevels<R extends { key: string }, L extends string>(
  groups: ReadonlyArray<{ saved: ReadonlyArray<R>; bases: ReadonlyArray<R> }>,
  levelOf: (row: R) => L | null | undefined,
): Map<L, number> {
  const counts = new Map<L, number>();
  for (const group of groups) {
    for (const row of [...group.saved, ...group.bases]) {
      const level = levelOf(row);
      if (level) counts.set(level, (counts.get(level) ?? 0) + 1);
    }
  }
  return counts;
}

/** The groups with only the rows `keep` leaves; a group left empty is dropped. */
export function filterRail<T extends RailTemplate>(groups: RailGroup<T>[], keep: (row: RailRow<T>) => boolean): RailGroup<T>[] {
  return groups
    .map((group) => ({ ...group, saved: group.saved.filter(keep), bases: group.bases.filter(keep) }))
    .filter((group) => group.saved.length + group.bases.length > 0);
}

/**
 * The catalog shapes of every type, each in the type its default cell's main block says (cruise reps at T are
 * intervals, M then T in one run is a progression). A shape that moves takes the new type's code and the group its
 * main block falls in there ("Combined" when that type has no such group).
 */
function catalogBasesByType(): Map<OfferedWorkoutType, BaseRow[]> {
  const out = new Map<OfferedWorkoutType, BaseRow[]>();
  RAIL_TYPES.forEach((own) => formsOfType(own).forEach((source) => {
    const sourceCell = catalogCell(source);
    const type = source.named ? own : structuralWorkoutType(own, sourceCell.steps, sourceCell.code) as OfferedWorkoutType;
    let form = source;
    let cell = sourceCell;
    if (type !== own) {
      const code = generateWorkoutCode(type, sourceCell.steps);
      const group = classifyWorkout(type, sourceCell.steps, code).group;
      const known = (TYPE_GROUPS[type] ?? []).some((one) => one.id === group);
      form = { ...source, type, group: known ? group : MIXED_GROUP };
      cell = { ...sourceCell, form, code };
    }
    const row: BaseRow = { kind: 'base', key: `f:${form.id}`, form, cell, cls: classifyWorkout(type, cell.steps, cell.code, form.named), title: formTitle(form) };
    out.set(type, [...(out.get(type) ?? []), row]);
  }));
  return out;
}

/** Every type with its groups; a type with nothing saved and no catalog shape is left out. */
export function buildRail<T extends RailTemplate>(
  templates: ReadonlyArray<T>,
  folders: ReadonlyArray<{ folderId: string; name: string; parentFolderId?: string }> = [],
): RailType<T>[] {
  const archived = archiveFolderIds(folders);
  const saved = new Map<OfferedWorkoutType, SavedRow<T>[]>();
  const old = new Map<OfferedWorkoutType, T[]>();
  templates.forEach((template) => {
    const type = typeOf(template);
    if (type === 'other') return;
    if (isArchivedTemplate(template, archived)) {
      old.set(type, [...(old.get(type) ?? []), template]);
      return;
    }
    // The tab follows the main block, not the stored type (owner 2026-12-13): a fartlek saved with a jog is intervals.
    const steps = template.steps as WorkoutStep[];
    const filed = structuralWorkoutType(type, steps, template.code);
    const cls = classifyWorkout(filed, steps, template.code ?? '');
    const code = filed === type ? liveWorkoutCode(template) : generateWorkoutCode(filed, steps, template.name);
    const row: SavedRow<T> = { kind: 'saved', key: `t:${template.templateId}`, template, cls, code };
    saved.set(filed, [...(saved.get(filed) ?? []), row]);
  });
  // Fewest repetitions on top, the most at the bottom; then the shorter rep, the shorter main part, the newest.
  const byReps = (a: SavedRow<T>, b: SavedRow<T>) =>
    compareByReps(a.cls, b.cls) || (b.template.updatedAt ?? '').localeCompare(a.template.updatedAt ?? '');
  const basesByType = catalogBasesByType();

  return RAIL_TYPES.flatMap((type) => {
    const rows = (saved.get(type) ?? []).sort(byReps);
    const codes = new Set(rows.map((row) => row.code));
    const bases = basesByType.get(type) ?? [];
    const groups = (TYPE_GROUPS[type] ?? []).map((group) => ({
      id: group.id,
      label: t(group.label),
      saved: rows.filter((row) => row.cls.group === group.id),
      // The beginners ladder goes step by step (regular, pyramid, long); every other group goes by repetitions.
      bases: bases.filter((base) => base.form.group === group.id && !codes.has(base.cell.code))
        .sort(group.id === 'ladder' ? (a, b) => ladderRank(a.form.id) - ladderRank(b.form.id) : (a, b) => compareByReps(a.cls, b.cls)),
    }));
    // A group the tree does not know goes under "Combined".
    const known = new Set(groups.map((group) => group.id));
    const stray = rows.filter((row) => !known.has(row.cls.group));
    if (stray.length) {
      const mixed = groups.find((group) => group.id === MIXED_GROUP);
      if (mixed) mixed.saved.push(...stray);
    }
    const kept = groups.filter((group) => group.saved.length || group.bases.length);
    const oldOfType = old.get(type) ?? [];
    if (!kept.length && !oldOfType.length) return [];
    return [{ type, label: t(WORKOUT_TYPE_LABELS[type]), groups: kept, savedCount: rows.length, totalCount: kept.reduce((sum, group) => sum + group.saved.length + group.bases.length, 0), old: oldOfType }];
  });
}

const matches = (query: string, ...texts: ReadonlyArray<string | null | undefined>) =>
  texts.some((text) => (text ?? '').toLowerCase().includes(query));

/** The type's groups with only the rows that match the search (code, name or shape title). */
export function searchRail<T extends RailTemplate>(railType: RailType<T>, query: string): RailGroup<T>[] {
  const q = query.trim().toLowerCase();
  if (!q) return railType.groups;
  return railType.groups
    .map((group) => ({
      ...group,
      saved: group.saved.filter((row) => matches(q, row.code, row.template.name, row.template.description)),
      bases: group.bases.filter((row) => matches(q, row.cell.code, row.title)),
    }))
    .filter((group) => group.saved.length || group.bases.length);
}

/** The exact rep lengths in the type (400 מ', 90″), distances first: the phone's interval filter. */
export function repChoices(railType: RailType): Array<{ rep: string; label: string }> {
  const reps = new Set<string>();
  railType.groups.forEach((group) => [...group.saved, ...group.bases].forEach((row) => { if (row.cls.rep) reps.add(row.cls.rep); }));
  return [...reps].sort((a, b) => repOrder(a) - repOrder(b)).map((rep) => ({ rep, label: tokenText(rep as never) }));
}

/**
 * The interval groups with no single rep that hold something (ladder and pyramid, combined): chips after the rep
 * lengths, so every interval workout sits behind one chip (owner 2026-11-28).
 */
export function noRepGroups(railType: RailType): Array<{ id: string; label: string }> {
  return railType.groups
    .filter((group) => [...group.saved, ...group.bases].some((row) => !row.cls.rep))
    .map((group) => ({ id: group.id, label: group.label }));
}

/** The groups narrowed to one rep (interval filter) or one group (other types); '' keeps everything. */
export function narrowRail<T extends RailTemplate>(groups: RailGroup<T>[], pick: { rep?: string; group?: string }): RailGroup<T>[] {
  if (pick.group) return groups.filter((group) => group.id === pick.group);
  if (!pick.rep) return groups;
  return groups
    .map((group) => ({ ...group, saved: group.saved.filter((row) => row.cls.rep === pick.rep), bases: group.bases.filter((row) => row.cls.rep === pick.rep) }))
    .filter((group) => group.saved.length || group.bases.length);
}

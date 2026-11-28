// The library as families: every saved workout classified (library-groups.ts), grouped by type, sub-group, rep and
// anchor, and laid on its catalog form's matrix (workout-catalog.ts). A family knows which cells hold a workout, which
// hold two (duplicates), which are missing inside the range the coach already uses, and how often it was scheduled.
// Catalog shapes nobody saved yet come as empty families, so every shape of every type is one click away.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { parseLibraryQuery, libraryItemType, type SearchableTemplate } from '../coach-board/library-search.ts';
import { classifyWorkout, INTERVAL_LADDER_GROUP, MIXED_GROUP, TYPE_GROUPS, type RepsBucket, type VolumeBucket, type WorkoutClass } from './library-groups.ts';
import {
  a,
  CATALOG_ANCHORS,
  catalogAnchorOf,
  catalogCell,
  cellKey,
  formMatrix,
  formTitle,
  n,
  OFFSET_KEY,
  parseCellKey,
  splitPaceOffset,
  stepsSignature,
  withDefaults,
  type CatalogCell,
  type CatalogForm,
  type CatalogParams,
  type ParamToken,
} from './workout-catalog.ts';
import { allForms, clubFormsVersion, formsOfType } from './workout-catalog-forms.ts';
import { SHARPENER_FORM_ID } from './workout-catalog-quality.ts';
import type { OfferedWorkoutType } from './workout-code.ts';

/** The folder the old library is moved into; nothing in it counts as an existing workout. */
export const ARCHIVE_FOLDER_NAME = 'ארכיון · מבנה ישן';

export type LibraryTemplate = SearchableTemplate & {
  templateId: string;
  steps: ReadonlyArray<WorkoutStep>;
  folderId?: string | null;
  status?: string | null;
  updatedAt?: string | null;
};

/** How a workout was used: the last day it was scheduled (athletes that day) and its 90-day athlete-days. */
export type TemplateUse = { date: string; athletes: number; uses?: number; distinctAthletes?: number };

export type FamilyMember<T extends LibraryTemplate = LibraryTemplate> = {
  template: T;
  cls: WorkoutClass;
  /** The matrix cell it sits in, or null (it goes under "Combined" at the bottom of the family). */
  cell: string | null;
};

export type FamilyCellState = {
  cell: CatalogCell;
  row: number;
  col: number;
  members: FamilyMember[];
  /** Athlete-days in the last 90 days over the cell's workouts. */
  uses: number;
  duplicate: boolean;
  /** Empty, inside the range the family already covers and within Daniels: one click creates it. */
  missing: boolean;
};

export type LibraryFamily<T extends LibraryTemplate = LibraryTemplate> = {
  key: string;
  type: OfferedWorkoutType;
  group: string;
  rep: string;
  anchor: string;
  form: CatalogForm | null;
  /** The form's parameters for this family (its anchor), on top of the form defaults. */
  params: CatalogParams;
  title: string;
  members: FamilyMember<T>[];
  /** Workouts on no cell of the matrix (odd structures). */
  combined: FamilyMember<T>[];
  /** A catalog shape with no saved workout yet. */
  catalogOnly: boolean;
  repsRange: [number, number] | null;
  rests: string[];
  kmRange: [number, number] | null;
  lastUse: TemplateUse | null;
  uses: number;
  rows: ReadonlyArray<ParamToken>;
  cols: ReadonlyArray<ParamToken>;
};

export function isArchivedTemplate(template: Pick<LibraryTemplate, 'status' | 'folderId'>, archiveFolderIds: ReadonlySet<string>): boolean {
  return template.status === 'archived' || Boolean(template.folderId && archiveFolderIds.has(template.folderId));
}

/** The ids of the archive folder and every folder inside it. */
export function archiveFolderIds(folders: ReadonlyArray<{ folderId: string; name: string; parentFolderId?: string }>): Set<string> {
  const ids = new Set(folders.filter((folder) => folder.name.trim() === ARCHIVE_FOLDER_NAME).map((folder) => folder.folderId));
  let grew = ids.size > 0;
  while (grew) {
    grew = false;
    folders.forEach((folder) => {
      if (folder.parentFolderId && ids.has(folder.parentFolderId) && !ids.has(folder.folderId)) {
        ids.add(folder.folderId);
        grew = true;
      }
    });
  }
  return ids;
}

// ── Forms and cells ─────────────────────────────────────────────────────────────────────────────────

const FORM_CLASS = new Map<string, WorkoutClass>();
/** Every cell of the type's forms (each anchor of the pace chip) by its structure signature. */
const SIGNATURES = new Map<OfferedWorkoutType, Map<string, CatalogCell[]>>();
let cachedVersion = 0;

/** A club shape edited under the same id must not keep its old class or cells. */
function freshCaches() {
  if (cachedVersion === clubFormsVersion()) return;
  cachedVersion = clubFormsVersion();
  FORM_CLASS.clear();
  SIGNATURES.clear();
}

/** How a form's default cell classifies (its rep and anchor). */
export function formClass(form: CatalogForm): WorkoutClass {
  freshCaches();
  const known = FORM_CLASS.get(form.id);
  if (known) return known;
  const cell = catalogCell(form);
  const found = classifyWorkout(form.type, cell.steps, cell.code, form.named);
  FORM_CLASS.set(form.id, found);
  return found;
}

const paceChip = (form: CatalogForm) => form.chips.find((chip) => chip.kind === 'anchor') ?? null;

/** The form's parameters with its pace chip set to `anchor` (when the form offers it). */
export function paramsForAnchor(form: CatalogForm, anchor: string): CatalogParams {
  const chip = paceChip(form);
  if (!chip || !anchor) return withDefaults(form);
  const own = catalogAnchorOf(anchor);
  const known = (CATALOG_ANCHORS as ReadonlyArray<string>).includes(own) || own === 'E';
  return known ? withDefaults(form, { [chip.key]: a(own as never) }) : withDefaults(form);
}

/** Where a classified workout sits: same main-part reps, rest and volume. */
const cellSignature = (cls: Pick<WorkoutClass, 'reps' | 'rest'>) => `${cls.reps}|${cls.rest}`;
const sameVolume = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.15, 0.04 * Math.max(a, b));

function cellClass(cell: CatalogCell): WorkoutClass {
  return classifyWorkout(cell.form.type, cell.steps, cell.code, cell.form.named);
}

function findCell(matrix: CatalogCell[][], cls: WorkoutClass): CatalogCell | null {
  for (const row of matrix) {
    for (const cell of row) {
      const own = cellClass(cell);
      if (cellSignature(own) === cellSignature(cls) && own.anchor === cls.anchor && sameVolume(own.mainKm, cls.mainKm)) return cell;
    }
  }
  return null;
}

/** Axis values that also cover the members' own counts and rests (9 × 400 adds a 9 row). */
function widenAxes(form: CatalogForm, members: ReadonlyArray<FamilyMember>): { rows: ParamToken[]; cols: ParamToken[] } {
  const rows = [...form.rows.values];
  const cols = form.cols ? [...form.cols.values] : [];
  const addSorted = (values: ParamToken[], token: ParamToken) => {
    if (values.includes(token)) return;
    values.push(token);
    values.sort((x, y) => Number(x.slice(1)) - Number(y.slice(1)));
  };
  members.forEach(({ cls }) => {
    if (form.rows.kind === 'count' && cls.reps > 0 && cls.reps <= 60) addSorted(rows, n(cls.reps));
    if (form.cols?.kind === 'rest' && /^t\d+$/.test(cls.rest)) addSorted(cols, cls.rest);
  });
  return { rows, cols };
}

function widenedFor(form: CatalogForm, members: ReadonlyArray<FamilyMember>): [ParamToken[], ParamToken[] | undefined] {
  const { rows, cols } = widenAxes(form, members);
  return [rows, form.cols ? cols : undefined];
}

/** The form that holds most of the family's workouts (ties: the same rep, then the first). */
function bestForm(type: OfferedWorkoutType, group: string, rep: string, anchor: string, members: ReadonlyArray<FamilyMember>): CatalogForm | null {
  const candidates = formsOfType(type).filter((form) => form.group === group && !form.boardOnly);
  if (candidates.length === 0) return null;
  let best: CatalogForm | null = null;
  let bestScore = -1;
  candidates.forEach((form) => {
    const own = formClass(form);
    const params = paramsForAnchor(form, anchor);
    const matrix = formMatrix(form, params, ...widenedFor(form, members));
    const fits = members.filter((member) => findCell(matrix, member.cls)).length;
    const score = fits * 4 + (own.rep === rep ? 2 : 0) + (own.anchor === anchor ? 1 : 0);
    if (score > bestScore) {
      best = form;
      bestScore = score;
    }
  });
  return bestScore >= 2 ? best : null;
}

// ── Families ────────────────────────────────────────────────────────────────────────────────────────

function range(values: number[]): [number, number] | null {
  return values.length ? [Math.min(...values), Math.max(...values)] : null;
}

function latestUse(uses: ReadonlyArray<TemplateUse | undefined>): TemplateUse | null {
  return uses.reduce<TemplateUse | null>((best, use) => (use && (!best || use.date > best.date) ? use : best), null);
}

const familyKey = (cls: Pick<WorkoutClass, 'type' | 'group' | 'rep' | 'anchor'>) => `${cls.type}|${cls.group}|${cls.rep}|${cls.anchor}`;

export type BuildFamiliesInput<T extends LibraryTemplate> = {
  templates: ReadonlyArray<T>;
  folders?: ReadonlyArray<{ folderId: string; name: string; parentFolderId?: string }>;
  usage?: ReadonlyMap<string, TemplateUse>;
  /** Add an empty family for every catalog shape nobody saved yet (default true). */
  withCatalog?: boolean;
};

function signatureIndex(type: OfferedWorkoutType): Map<string, CatalogCell[]> {
  freshCaches();
  const known = SIGNATURES.get(type);
  if (known) return known;
  const index = new Map<string, CatalogCell[]>();
  formsOfType(type).forEach((form) => {
    const chip = paceChip(form);
    (chip ? chip.values : [null]).forEach((value) => {
      const params = chip && value ? withDefaults(form, { [chip.key]: value }) : withDefaults(form);
      [catalogCell(form, params), ...formMatrix(form, params).flat()].forEach((cell) => {
        const signature = stepsSignature(cell.steps);
        const known = index.get(signature) ?? [];
        if (!known.some((one) => one.key === cell.key)) index.set(signature, [...known, cell]);
      });
    });
  });
  SIGNATURES.set(type, index);
  return index;
}

/**
 * The catalog cell a workout was made from: the same steps exactly, in the form of its own group and rep first.
 * A workout whose anchored runs all carry one pace adjustment (@T-5s, @10K95%) is that cell with the adjustment chip.
 */
export function exactCell(type: OfferedWorkoutType, steps: ReadonlyArray<WorkoutStep>, cls: WorkoutClass): CatalogCell | null {
  const plain = bestExactCell(type, steps, cls);
  if (plain) return plain;
  const split = splitPaceOffset(steps);
  if (!split?.token) return null;
  const bare = bestExactCell(type, split.steps, cls);
  return bare ? catalogCell(bare.form, { ...bare.params, [OFFSET_KEY]: split.token }) : null;
}

function bestExactCell(type: OfferedWorkoutType, steps: ReadonlyArray<WorkoutStep>, cls: WorkoutClass): CatalogCell | null {
  const cells = signatureIndex(type).get(stepsSignature(steps)) ?? [];
  const rank = (cell: CatalogCell) => {
    const own = formClass(cell.form);
    return (cell.form.group === cls.group ? 4 : 0) + (own.rep === cls.rep ? 2 : 0) + (cell.form.boardOnly ? 0 : 1);
  };
  return cells.reduce<CatalogCell | null>((best, cell) => (!best || rank(cell) > rank(best) ? cell : best), null);
}

type Grouped<T extends LibraryTemplate> = { form: CatalogForm | null; params: CatalogParams; members: FamilyMember<T>[] };

/**
 * Active workouts not built from a catalog cell (old structure): the ones the archive run moves to ARCHIVE_FOLDER_NAME.
 * Workouts already archived are left out; a type outside the families ('other') counts as old structure.
 */
export function legacyTemplateIds(templates: ReadonlyArray<LibraryTemplate>, folders: ReadonlyArray<{ folderId: string; name: string; parentFolderId?: string }> = []): string[] {
  const archived = archiveFolderIds(folders);
  return templates
    .filter((template) => !isArchivedTemplate(template, archived))
    .filter((template) => {
      const type = libraryItemType(template);
      if (type === 'other') return true;
      return !exactCell(type, template.steps, classifyWorkout(type, template.steps, template.code ?? ''));
    })
    .map((template) => template.templateId);
}

export function buildFamilies<T extends LibraryTemplate>({ templates, folders = [], usage = new Map(), withCatalog = true }: BuildFamiliesInput<T>): LibraryFamily<T>[] {
  const archived = archiveFolderIds(folders);
  const byKey = new Map<string, Grouped<T>>();
  const loose = new Map<string, FamilyMember<T>[]>();
  const formKey = (form: CatalogForm, anchor: string) => `${form.type}|${form.group}|form:${form.id}|${anchor}`;
  const add = (key: string, form: CatalogForm, params: CatalogParams, member: FamilyMember<T>) => {
    const entry = byKey.get(key) ?? { form, params, members: [] };
    entry.members.push(member);
    byKey.set(key, entry);
  };
  templates.forEach((template) => {
    if (isArchivedTemplate(template, archived)) return;
    const type = libraryItemType(template);
    if (type === 'other') return;
    const cls = classifyWorkout(type, template.steps, template.code ?? '');
    const exact = exactCell(type, template.steps, cls);
    if (exact) {
      add(formKey(exact.form, cls.anchor), exact.form, paramsForAnchor(exact.form, cls.anchor), { template, cls, cell: exact.key });
      return;
    }
    const key = familyKey(cls);
    loose.set(key, [...(loose.get(key) ?? []), { template, cls, cell: null }]);
  });
  // Workouts made elsewhere: the form whose matrix holds most of them, else a family of their own (all "Combined").
  loose.forEach((members, key) => {
    const { type, group, rep, anchor } = members[0].cls;
    // A ladder or pyramid made elsewhere is its own sequence, never a cell of another sequence's matrix.
    const form = group === MIXED_GROUP || (type === 'intervals' && group === INTERVAL_LADDER_GROUP) ? null : bestForm(type, group, rep, anchor, members);
    if (!form) {
      byKey.set(key, { form: null, params: {}, members });
      return;
    }
    const params = paramsForAnchor(form, anchor);
    const matrix = formMatrix(form, params, ...widenedFor(form, members));
    members.forEach((member) => add(formKey(form, anchor), form, params, { ...member, cell: findCell(matrix, member.cls)?.key ?? null }));
  });

  const usedForms = new Set<string>();
  const families: LibraryFamily<T>[] = [];
  byKey.forEach(({ form, params, members }, key) => {
    const { type, rep, anchor } = members[0].cls;
    const group = form?.group ?? members[0].cls.group;
    const axes = form ? widenAxes(form, members) : { rows: [], cols: [] };
    const placed = members.filter((member) => member.cell);
    const combined = members.filter((member) => !member.cell);
    if (form) usedForms.add(form.id);
    const all = [...placed, ...combined];
    const uses = all.map((member) => usage.get(member.template.templateId));
    families.push({
      key,
      type,
      group,
      rep,
      anchor,
      form,
      params,
      title: form ? formTitle(form) : members[0].template.name,
      members: placed,
      combined,
      catalogOnly: false,
      repsRange: range(all.map((member) => member.cls.reps).filter((count) => count > 0)),
      rests: [...new Set(all.map((member) => member.cls.rest).filter(Boolean))],
      kmRange: range(all.map((member) => member.cls.mainKm).filter((km) => km > 0)),
      lastUse: latestUse(uses),
      uses: uses.reduce((sum, use) => sum + (use?.uses ?? 0), 0),
      rows: axes.rows,
      cols: axes.cols,
    });
  });

  if (withCatalog) {
    allForms().forEach((form) => {
      if (usedForms.has(form.id)) return;
      const own = formClass(form);
      families.push({
        key: `form:${form.id}`,
        type: form.type,
        group: form.group,
        rep: own.rep,
        anchor: own.anchor,
        form,
        params: withDefaults(form),
        title: formTitle(form),
        members: [],
        combined: [],
        catalogOnly: true,
        repsRange: null,
        rests: [],
        kmRange: null,
        lastUse: null,
        uses: 0,
        rows: form.rows.values,
        cols: form.cols?.values ?? [],
      });
    });
  }
  return families;
}

/** The family's matrix with what each cell holds: workouts, uses, duplicates and missing cells. */
export function familyCells(family: LibraryFamily, usage: ReadonlyMap<string, TemplateUse> = new Map(), params: CatalogParams = {}): FamilyCellState[][] {
  if (!family.form) return [];
  const form = family.form;
  const matrix = formMatrix(form, { ...family.params, ...params }, family.rows, form.cols ? family.cols : undefined);
  const byCell = new Map<string, FamilyMember[]>();
  // A chip change (another anchor) moves the cells: match the workouts again against this matrix.
  const sameChips = Object.keys(params).every((key) => key === OFFSET_KEY || family.params[key] === params[key]);
  // Each pace adjustment is its own matrix: only the workouts saved with the chosen one fill it.
  const offset = withDefaults(form, { ...family.params, ...params })[OFFSET_KEY] ?? null;
  family.members.filter((member) => memberOffset(member) === offset).forEach((member) => {
    const key = sameChips ? member.cell : findCell(matrix, member.cls)?.key ?? null;
    if (key) byCell.set(key, [...(byCell.get(key) ?? []), member]);
  });
  const states = matrix.map((row, r) => row.map((cell, c): FamilyCellState => {
    const members = byCell.get(cell.key) ?? [];
    return {
      cell,
      row: r,
      col: c,
      members,
      uses: members.reduce((sum, member) => sum + (usage.get(member.template.templateId)?.uses ?? 0), 0),
      duplicate: members.length > 1,
      missing: false,
    };
  }));
  const filled = states.flat().filter((state) => state.members.length > 0);
  if (filled.length >= 2) {
    const [r0, r1] = [Math.min(...filled.map((s) => s.row)), Math.max(...filled.map((s) => s.row))];
    const [c0, c1] = [Math.min(...filled.map((s) => s.col)), Math.max(...filled.map((s) => s.col))];
    states.flat().forEach((state) => {
      state.missing = state.members.length === 0 && !state.cell.cap && state.row >= r0 && state.row <= r1 && state.col >= c0 && state.col <= c1;
    });
  }
  return states;
}

/** The pace adjustment a member was saved with (its cell's chip), or null for the anchor itself. */
export function memberOffset(member: Pick<FamilyMember, 'cell'>): ParamToken | null {
  return (member.cell ? parseCellKey(member.cell)?.params[OFFSET_KEY] : undefined) ?? null;
}

export function versions(family: Pick<LibraryFamily, 'members' | 'combined'>): number {
  return family.members.length + family.combined.length;
}

// ── Filter, sort and the tree ───────────────────────────────────────────────────────────────────────

export type FamilyMeasure = 'all' | 'distance' | 'time';
export type FamilySort = 'usage' | 'volume' | 'name';

export type FamilyFilter = {
  type?: OfferedWorkoutType | null;
  group?: string | null;
  measure?: FamilyMeasure;
  anchors?: ReadonlyArray<string>;
  repsBuckets?: ReadonlyArray<RepsBucket>;
  volumeBuckets?: ReadonlyArray<VolumeBucket>;
  /** Only families not scheduled in the last 60 days. */
  idle60?: boolean;
  /** Only families with saved workouts. */
  savedOnly?: boolean;
};

const DAY_MS = 86_400_000;

export function daysSince(date: string, today: Date): number {
  return Math.max(0, Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / DAY_MS));
}

export function familyMeasure(family: LibraryFamily): FamilyMeasure {
  if (family.rep.startsWith('d')) return 'distance';
  if (family.rep.startsWith('t')) return 'time';
  const kind = family.form?.rows.kind;
  return kind === 'distance' ? 'distance' : kind === 'time' ? 'time' : 'all';
}

export function filterFamilies<F extends LibraryFamily>(families: ReadonlyArray<F>, filter: FamilyFilter, today = new Date()): F[] {
  const all = (family: F) => [...family.members, ...family.combined];
  return families.filter((family) => {
    if (filter.type && family.type !== filter.type) return false;
    if (filter.group && family.group !== filter.group) return false;
    if (filter.savedOnly && family.catalogOnly) return false;
    if (filter.measure && filter.measure !== 'all') {
      const own = familyMeasure(family);
      if (own !== 'all' && own !== filter.measure) return false;
    }
    if (filter.anchors?.length && !filter.anchors.includes(family.anchor)) return false;
    if (filter.repsBuckets?.length) {
      const buckets = family.catalogOnly
        ? [formClass(family.form as CatalogForm).repsBucket]
        : all(family).map((member) => member.cls.repsBucket);
      if (!buckets.some((bucket) => bucket && filter.repsBuckets?.includes(bucket))) return false;
    }
    if (filter.volumeBuckets?.length) {
      const buckets = family.catalogOnly
        ? [formClass(family.form as CatalogForm).volumeBucket]
        : all(family).map((member) => member.cls.volumeBucket);
      if (!buckets.some((bucket) => filter.volumeBuckets?.includes(bucket))) return false;
    }
    if (filter.idle60 && family.lastUse && daysSince(family.lastUse.date, today) < 60) return false;
    return true;
  });
}

export function sortFamilies<F extends LibraryFamily>(families: ReadonlyArray<F>, sort: FamilySort, locale = 'he'): F[] {
  const name = (x: F, y: F) => x.title.localeCompare(y.title, locale);
  const saved = (x: F, y: F) => Number(x.catalogOnly) - Number(y.catalogOnly);
  const compare: Record<FamilySort, (x: F, y: F) => number> = {
    usage: (x, y) => saved(x, y) || y.uses - x.uses || (y.lastUse?.date ?? '').localeCompare(x.lastUse?.date ?? '') || versions(y) - versions(x) || name(x, y),
    volume: (x, y) => saved(x, y) || (y.kmRange?.[1] ?? formClass(y.form as CatalogForm).mainKm) - (x.kmRange?.[1] ?? formClass(x.form as CatalogForm).mainKm) || name(x, y),
    name: (x, y) => saved(x, y) || name(x, y),
  };
  return [...families].sort(compare[sort]);
}

export type TreeCounts = Map<OfferedWorkoutType, { workouts: number; groups: Map<string, number> }>;

/** Saved workouts per type and per sub-group (the tree rail); a sub-group with no workout and no shape is hidden. */
export function treeCounts(families: ReadonlyArray<LibraryFamily>): TreeCounts {
  const counts: TreeCounts = new Map();
  families.forEach((family) => {
    const entry = counts.get(family.type) ?? { workouts: 0, groups: new Map<string, number>() };
    entry.workouts += versions(family);
    entry.groups.set(family.group, (entry.groups.get(family.group) ?? 0) + versions(family));
    counts.set(family.type, entry);
  });
  return counts;
}

/** The type's sub-groups that hold something (a workout or a catalog shape), in tree order. */
export function visibleGroups(type: OfferedWorkoutType, families: ReadonlyArray<LibraryFamily>): string[] {
  const present = new Set(families.filter((family) => family.type === type).map((family) => family.group));
  return TYPE_GROUPS[type].map((group) => group.id).filter((id) => present.has(id));
}

// ── Search jumps ────────────────────────────────────────────────────────────────────────────────────

export type CellJump = { family: LibraryFamily; cellKey: string | null };

const ANCHOR_WORDS: ReadonlyArray<readonly [string, RegExp]> = [
  ['3K', /^@?3k$|^@?r$/i],
  ['I', /^@?i$/i],
  ['5K', /^@?5k$/i],
  ['10K', /^@?10k$/i],
  ['HM', /^@?hm$|^חצי$/i],
  ['M', /^@?m$|^מרתון$/i],
  ['T', /^@?t$|^סף$/i],
];

/**
 * A query that names a structure ("6×1k 10k", "8x400", "3 דקות") jumps to that family and cell; a pace word after it
 * ("10k", "@T") is the anchor, not a distance. Null when the query names no structure.
 */
export function jumpFromQuery(query: string, families: ReadonlyArray<LibraryFamily>): CellJump | null {
  const terms = parseLibraryQuery(query);
  const structure = terms.find((term) => term.kind === 'structure');
  const duration = terms.find((term) => term.kind === 'duration');
  let count: number | null = null;
  let rep = '';
  if (structure && structure.kind === 'structure') {
    count = structure.structure.count;
    rep = structure.structure.meters ? `d${structure.structure.meters}` : structure.structure.seconds ? `t${structure.structure.seconds}` : '';
  } else if (duration && duration.kind === 'duration') {
    rep = `t${duration.seconds}`;
  }
  if (!rep) return null;
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const anchor = ANCHOR_WORDS.find(([, pattern]) => words.some((word) => pattern.test(word)))?.[0] ?? '';
  const candidates = families
    .filter((family) => family.rep === rep && family.form)
    // The race-week sharpener is a special session: a plain "6×1k" means the regular reps.
    .sort((x, y) => Number(x.form?.id === SHARPENER_FORM_ID) - Number(y.form?.id === SHARPENER_FORM_ID) || Number(y.anchor === anchor) - Number(x.anchor === anchor) || Number(x.catalogOnly) - Number(y.catalogOnly) || versions(y) - versions(x));
  const family = candidates[0];
  if (!family || !family.form) return null;
  const form = family.form;
  const params = anchor && family.anchor !== anchor ? paramsForAnchor(form, anchor) : family.params;
  if (count === null || form.rows.kind !== 'count') return { family, cellKey: null };
  return { family: { ...family, params }, cellKey: cellKey(form, { ...params, [form.rows.key]: n(count) }) };
}

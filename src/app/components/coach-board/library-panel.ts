import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts.ts';
import { effectiveFolderId, SYSTEM_FOLDERS, UNFILED_FOLDER_ID, customFolderOptions } from '../planning/library-folders.ts';
import { matchesLibraryQuery } from '../planning/library-filters.ts';
import { normalizeCodeText } from '../planning/workout-code.ts';

// S7-05 / S7-07: the Library as the board uses it: collapsible folders, search that opens the folders
// it finds something in, and the coach's favorites and recent workouts (kept in this browser).

export type LibrarySection<T> = {
  id: string;
  /** English source for system folders (render with t()), the coach's own name for custom ones and for "No folder". */
  label: string;
  kind: 'system' | 'custom' | 'unfiled';
  items: T[];
};

type SectionItem = Pick<WorkoutTemplate, 'name' | 'notes' | 'description' | 'code' | 'folderId' | 'workoutType' | 'updatedAt'>;

function byName<T extends { name: string }>(a: T, b: T) {
  return normalizeCodeText(a.name).localeCompare(normalizeCodeText(b.name));
}

/**
 * Folders that hold at least one matching workout: the coach's own first, then the type folders in their
 * fixed order, then "No folder". An empty `query` keeps everything.
 */
export function buildLibrarySections<T extends SectionItem>(
  templates: readonly T[],
  folders: ReadonlyArray<WorkoutTemplateFolder>,
  query: string,
): Array<LibrarySection<T>> {
  const customIds = new Set(folders.map((folder) => folder.folderId));
  const matching = templates.filter((template) => matchesLibraryQuery(template, query));
  const byFolder = new Map<string, T[]>();
  matching.forEach((template) => {
    const id = effectiveFolderId(template, customIds);
    byFolder.set(id, [...(byFolder.get(id) ?? []), template]);
  });
  const sections: Array<LibrarySection<T>> = [];
  customFolderOptions(folders).forEach((folder) => sections.push({ id: folder.id, label: folder.label, kind: 'custom', items: [] }));
  SYSTEM_FOLDERS.forEach((folder) => sections.push({ id: folder.id, label: folder.label, kind: 'system', items: [] }));
  sections.push({ id: UNFILED_FOLDER_ID, label: '', kind: 'unfiled', items: [] });
  return sections
    .map((section) => ({ ...section, items: (byFolder.get(section.id) ?? []).sort(byName) }))
    .filter((section) => section.items.length > 0);
}

/**
 * Which folders show open: while searching, every folder with a match (so "1500" finds a workout in a closed
 * folder); otherwise the ones the coach opened.
 */
export function isSectionOpen(sectionId: string, query: string, opened: ReadonlySet<string>): boolean {
  return query.trim() !== '' || opened.has(sectionId);
}

export const FAVORITES_KEY = 'rc.library.favorites.v1';
export const RECENT_KEY = 'rc.library.recent.v1';
export const MAX_RECENT = 8;

export function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

/** Newest first, no repeats, at most `max`. */
export function pushRecent(ids: readonly string[], id: string, max = MAX_RECENT): string[] {
  return [id, ...ids.filter((item) => item !== id)].slice(0, max);
}

/** The ids that still match a workout, in the given order. */
export function resolveTemplates<T extends { templateId: string }>(ids: readonly string[], templates: readonly T[]): T[] {
  const byId = new Map(templates.map((template) => [template.templateId, template]));
  return ids.map((id) => byId.get(id)).filter((template): template is T => Boolean(template));
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function storage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readIds(key: string, store: StorageLike | null = storage()): string[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(key) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function writeIds(key: string, ids: readonly string[], store: StorageLike | null = storage()): void {
  try {
    store?.setItem(key, JSON.stringify(ids));
  } catch {
    // A private window or blocked storage: the lists just do not persist.
  }
}

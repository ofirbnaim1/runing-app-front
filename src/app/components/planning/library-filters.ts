// Client-side search and sort for the Glass Workout Library. The list endpoint is unchanged;
// this only narrows and orders what it returned.

import { ALL_FOLDERS_ID, matchesFolder } from './library-folders.ts';
import { normalizeCodeText } from './workout-code.ts';

export type LibrarySort = 'recent' | 'az';

export type LibraryItem = {
  name: string;
  notes?: string | null;
  description?: string | null;
  code?: string | null;
  folderId?: string | null;
  workoutType?: string | null;
  updatedAt?: string | null;
};

export type LibraryFolderFilter = {
  folderId: string;
  /** Ids of the coach's own folders that still exist (a deleted folder's templates fall back to their type). */
  customFolderIds: ReadonlySet<string>;
};

function normalize(value: string | null | undefined) {
  return normalizeCodeText(value);
}

/** Every whitespace-separated term must appear in the name, code, description or notes. */
export function matchesLibraryQuery(item: LibraryItem, query: string): boolean {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = [item.name, item.code, item.description, item.notes].map(normalize).join(' ');
  return terms.every((term) => haystack.includes(term));
}

export function filterAndSortLibrary<T extends LibraryItem>(
  items: readonly T[],
  query: string,
  sort: LibrarySort,
  folder?: LibraryFolderFilter,
): T[] {
  const folderId = folder?.folderId ?? ALL_FOLDERS_ID;
  const customIds = folder?.customFolderIds ?? new Set<string>();
  const filtered = items.filter((item) => matchesFolder(item, folderId, customIds) && matchesLibraryQuery(item, query));
  if (sort === 'az') {
    return filtered.sort((a, b) => normalize(a.name).localeCompare(normalize(b.name)) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }
  return filtered.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

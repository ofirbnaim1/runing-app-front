// Client-side search and sort for the Glass Workout Library. The list endpoint is unchanged;
// this only narrows and orders what it returned.

export type LibrarySort = 'recent' | 'az';

export type LibraryItem = {
  name: string;
  notes?: string | null;
  updatedAt?: string | null;
};

function normalize(value: string | null | undefined) {
  return (value ?? '').trim().toLocaleLowerCase();
}

/** Every whitespace-separated term must appear in the name or the notes. */
export function matchesLibraryQuery(item: LibraryItem, query: string): boolean {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = `${normalize(item.name)} ${normalize(item.notes)}`;
  return terms.every((term) => haystack.includes(term));
}

export function filterAndSortLibrary<T extends LibraryItem>(items: readonly T[], query: string, sort: LibrarySort): T[] {
  const filtered = items.filter((item) => matchesLibraryQuery(item, query));
  if (sort === 'az') {
    return filtered.sort((a, b) => normalize(a.name).localeCompare(normalize(b.name)) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  }
  return filtered.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

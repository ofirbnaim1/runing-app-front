import { tk } from '../../i18n/i18n.ts';
import { resolveTemplates } from './library-panel.ts';
import { searchLibrary, type SearchableTemplate } from './library-search.ts';
import { addDays } from './week-autofill.ts';

// Board studio, stage 4: the command palette (/ or Ctrl+K). The coach types what the workout is; with nothing
// typed it offers what the targets ran on the same day last week, the recent and the favorite workouts.

export type PaletteSectionId = 'lastWeek' | 'recent' | 'favorites' | 'all' | 'results';

export const PALETTE_SECTION_LABELS: Readonly<Record<PaletteSectionId, string>> = {
  lastWeek: tk('Same day last week'),
  recent: tk('Recent'),
  favorites: tk('Favorites'),
  all: tk('All workouts'),
  results: tk('Results'),
};

export type PaletteTemplate = SearchableTemplate & { templateId: string };
export type PaletteSection<T> = { id: PaletteSectionId; items: T[] };

const MAX_RESULTS = 40;

/** The palette's sections; a workout shows once, in its first section. */
export function paletteSections<T extends PaletteTemplate>(input: {
  templates: readonly T[];
  query: string;
  recent: readonly string[];
  favorites: readonly string[];
  lastWeek: readonly string[];
}): PaletteSection<T>[] {
  const { templates, query } = input;
  if (query.trim()) return [{ id: 'results', items: searchLibrary(templates, query).slice(0, MAX_RESULTS) }];
  const seen = new Set<string>();
  const take = (items: readonly T[]) => items.filter((item) => !seen.has(item.templateId) && seen.add(item.templateId));
  const sections: PaletteSection<T>[] = [
    { id: 'lastWeek', items: take(resolveTemplates(input.lastWeek, templates)) },
    { id: 'recent', items: take(resolveTemplates(input.recent, templates)) },
    { id: 'favorites', items: take(resolveTemplates(input.favorites, templates)) },
    { id: 'all', items: take(templates) },
  ];
  return sections.filter((section) => section.items.length > 0);
}

/** The Library workouts the targets had on the same weekday a week before, the most common first. */
export function lastWeekTemplateIds(
  assignments: ReadonlyArray<{ athleteId: string; scheduledDate: string; sourceTemplateId?: string | null }>,
  cells: ReadonlyArray<{ athleteId: string; date: string }>,
): string[] {
  const wanted = new Set(cells.map((cell) => `${cell.athleteId}|${addDays(cell.date, -7)}`));
  const counts = new Map<string, number>();
  assignments.forEach((item) => {
    if (!item.sourceTemplateId || !wanted.has(`${item.athleteId}|${item.scheduledDate.slice(0, 10)}`)) return;
    counts.set(item.sourceTemplateId, (counts.get(item.sourceTemplateId) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** Shift+Enter: the same targets, `days` later ("id|date" keys). */
export function shiftCellKeys(keys: readonly string[], days: number): string[] {
  return keys.map((key) => {
    const at = key.lastIndexOf('|');
    return `${key.slice(0, at)}|${addDays(key.slice(at + 1), days)}`;
  });
}

/** / or Ctrl/⌘+K opens the palette, but not while the coach is typing. */
export function isPaletteShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>, typing: boolean): boolean {
  if (event.altKey) return false;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') return true;
  return event.key === '/' && !event.ctrlKey && !event.metaKey && !typing;
}

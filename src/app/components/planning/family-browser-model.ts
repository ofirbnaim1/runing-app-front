// What the family browser shows, kept out of the components: the anchor colour of a family, its usage line, the
// club's pace range for a cell, the "Recent" folder, the dot mini-matrix on a card and the text search.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { t, tn } from '../../i18n/i18n.ts';
import { assignParts } from '../coach-board/assign-flow.ts';
import { estimatePart, type AthletePaceContext } from '../coach-board/athlete-estimate.ts';
import { searchLibrary } from '../coach-board/library-search.ts';
import { WORKOUT_TYPE_LABELS } from './library-folders.ts';
import { TYPE_GROUPS } from './library-groups.ts';
import { daysSince, familyCells, type FamilyCellState, type LibraryFamily, type TemplateUse } from './library-families.ts';
import { catalogCell } from './workout-catalog.ts';

/** The milky colour of an anchor (tokens in library-families.css). */
export type AnchorTone = '3k' | '5k' | '10k' | 't' | 'hm' | 'm' | 'e' | 'x';

export function anchorTone(anchor: string): AnchorTone {
  switch (anchor.toUpperCase()) {
    case '3K':
    case 'R':
    case '1500':
      return '3k';
    case '5K':
    case 'I':
      return '5k';
    case '10K':
      return '10k';
    case 'T':
    case '15K':
      return 't';
    case 'HM':
      return 'hm';
    case 'M':
      return 'm';
    case 'E':
    case '':
      return 'e';
    default:
      return 'x';
  }
}

/** The anchor as a badge reads it: @5K, @T, or nothing for easy running. */
export function anchorBadge(anchor: string): string {
  return anchor && anchor !== 'E' ? `@${anchor}` : '';
}

/** "Used 3 days ago · 6 athletes" / "Not scheduled". */
export function usageLine(use: TemplateUse | null, today = new Date()): { used: boolean; text: string } {
  if (!use) return { used: false, text: t('Not scheduled') };
  const days = daysSince(use.date, today);
  const when = days === 0 ? t('today') : days === 1 ? t('yesterday') : tn(days, '{count} day ago', '{count} days ago');
  const athletes = use.distinctAthletes ?? use.athletes;
  return { used: true, text: athletes > 0 ? `${when} · ${tn(athletes, '{count} athlete', '{count} athletes')}` : when };
}

/** The main part's pace across the club's athletes (fastest – slowest, seconds per km), and how many have paces. */
export function clubPaceRange(steps: ReadonlyArray<WorkoutStep>, athletes: ReadonlyArray<{ pace?: AthletePaceContext }>): { fast: number; slow: number; count: number } | null {
  const main = assignParts(steps).main;
  if (main.length === 0) return null;
  const paces = athletes
    .filter((athlete) => athlete.pace?.anchors)
    .map((athlete) => estimatePart(main, athlete.pace as AthletePaceContext)?.avgPace ?? null)
    .filter((pace): pace is number => pace !== null && pace > 0);
  if (paces.length === 0) return null;
  return { fast: Math.min(...paces), slow: Math.max(...paces), count: paces.length };
}

/** The ten workouts scheduled last (the "Recent" folder). */
export function recentTemplateIds(usage: ReadonlyMap<string, TemplateUse>, limit = 10): string[] {
  return [...usage.entries()]
    .sort(([, x], [, y]) => y.date.localeCompare(x.date))
    .slice(0, limit)
    .map(([templateId]) => templateId);
}

export type DotState = 'filled' | 'duplicate' | 'missing' | 'cap' | 'empty';

/** The card's mini-matrix: one dot per cell (at most 8 rows × 5 columns, around the cells in use). */
export function miniDots(cells: ReadonlyArray<ReadonlyArray<FamilyCellState>>, maxRows = 8, maxCols = 5): DotState[][] {
  if (cells.length === 0) return [];
  const used = cells.flat().filter((state) => state.members.length > 0);
  const centre = (values: number[], fallback: number) => (values.length ? Math.round((Math.min(...values) + Math.max(...values)) / 2) : fallback);
  const window = (size: number, max: number, middle: number) => {
    const start = Math.max(0, Math.min(size - max, middle - Math.floor(max / 2)));
    return [start, Math.min(size, start + max)];
  };
  const [r0, r1] = window(cells.length, maxRows, centre(used.map((state) => state.row), Math.floor(cells.length / 2)));
  const [c0, c1] = window(cells[0].length, maxCols, centre(used.map((state) => state.col), 0));
  return cells.slice(r0, r1).map((row) => row.slice(c0, c1).map((state): DotState => {
    if (state.duplicate) return 'duplicate';
    if (state.members.length > 0) return 'filled';
    if (state.cell.cap) return 'cap';
    return state.missing ? 'missing' : 'empty';
  }));
}

/** Steps that show what the family is: its first workout, else the shape's default cell. */
export function familySteps(family: LibraryFamily): WorkoutStep[] {
  const first = family.members[0] ?? family.combined[0];
  if (first) return [...first.template.steps];
  return family.form ? catalogCell(family.form, family.params).steps : [];
}

/** The cells of a family, cached per family object (cards and the pane read them often). */
const CELLS = new WeakMap<LibraryFamily, FamilyCellState[][]>();
export function cachedCells(family: LibraryFamily, usage: ReadonlyMap<string, TemplateUse>): FamilyCellState[][] {
  const known = CELLS.get(family);
  if (known) return known;
  const cells = familyCells(family, usage);
  CELLS.set(family, cells);
  return cells;
}

/** Families whose title, type, sub-group or any workout (name, code, structure) matches the query. */
export function searchFamilies<F extends LibraryFamily>(families: ReadonlyArray<F>, query: string): F[] {
  const text = query.trim().toLowerCase();
  if (!text) return [...families];
  const templates = families.flatMap((family) => [...family.members, ...family.combined].map((member) => member.template));
  const hits = new Set(searchLibrary(templates, query).map((template) => template.templateId));
  return families.filter((family) => {
    if ([...family.members, ...family.combined].some((member) => hits.has(member.template.templateId))) return true;
    const group = TYPE_GROUPS[family.type].find((one) => one.id === family.group);
    const words = [family.title, t(WORKOUT_TYPE_LABELS[family.type]), group ? t(group.label) : '', anchorBadge(family.anchor)].join(' ').toLowerCase();
    return text.split(/\s+/).every((word) => words.includes(word));
  });
}

/** "6–12 reps · 60″/90″ · 4.8–7.2 km" on a card. */
export function familyFacts(family: LibraryFamily, restText: (token: string) => string): string[] {
  const facts: string[] = [];
  if (family.repsRange) {
    const [low, high] = family.repsRange;
    facts.push(low === high ? tn(low, '{count} rep', '{count} reps') : t('{low}–{high} reps', { low, high }));
  }
  if (family.rests.length) facts.push(family.rests.slice(0, 3).map(restText).join(' / '));
  if (family.kmRange) {
    const [low, high] = family.kmRange;
    facts.push(low === high ? t('{km} km', { km: low.toFixed(1) }) : t('{low}–{high} km', { low: low.toFixed(1), high: high.toFixed(1) }));
  }
  return facts;
}

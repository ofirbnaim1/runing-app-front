import { addDaysIso } from '../planning/assignment-board.ts';
import type { BoardRow, CoachBoardAssignment } from './board-grid.ts';

// C5: the phone shows one day at a time (a week strip, then a row per athlete). Pure helpers only.

/** Hebrew-friendly search text: no niqqud, lower case, single spaces. */
export function normalizeNameSearch(text: string): string {
  return text.normalize('NFC').replace(/[֑-ׇ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

type RowLike = Pick<BoardRow<CoachBoardAssignment>, 'athleteId' | 'name' | 'cells'>;

/** How many athletes have at least one workout on `date`, out of all rows. */
export function countScheduledAthletes(rows: readonly RowLike[], date: string): { scheduled: number; total: number } {
  let scheduled = 0;
  rows.forEach((row) => {
    const cell = row.cells.find((item) => item.date === date);
    if (cell && cell.chips.length > 0) scheduled += 1;
  });
  return { scheduled, total: rows.length };
}

/** The day a phone opens on for a week: today inside the current week, else the week's first day. */
export function pickSelectedDate(weekStart: string, today: string, current?: string): string {
  const weekEnd = addDaysIso(weekStart, 6);
  if (current && current >= weekStart && current <= weekEnd) return current;
  return today >= weekStart && today <= weekEnd ? today : weekStart;
}

/** Rows whose athlete name contains the search text (Hebrew-friendly); an empty search keeps all. */
export function filterRowsByName<T extends { name: string }>(rows: readonly T[], query: string): T[] {
  const needle = normalizeNameSearch(query);
  if (!needle) return [...rows];
  return rows.filter((row) => normalizeNameSearch(row.name).includes(needle));
}
